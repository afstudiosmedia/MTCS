"""Package web-only MTCS changes using a verified native APK. Sign output separately.

This keeps native code, OCR models, resources and permissions byte-identical.
Use the full Gradle build whenever native source or dependencies change.
"""
import argparse
import copy
import struct
import zipfile
from pathlib import Path


def manifest_attributes(data):
    u16 = lambda offset: struct.unpack_from('<H', data, offset)[0]
    u32 = lambda offset: struct.unpack_from('<I', data, offset)[0]
    strings, result = [], {}
    offset = u16(2)
    while offset < len(data):
        kind, header, size = u16(offset), u16(offset + 2), u32(offset + 4)
        if kind == 1:
            count, flags, start = u32(offset + 8), u32(offset + 16), u32(offset + 20)
            def length8(p):
                v = data[p]
                return (((v & 127) << 8) | data[p + 1], p + 2) if v & 128 else (v, p + 1)
            for index in range(count):
                p = offset + start + u32(offset + header + index * 4)
                if flags & 0x100:
                    _, p = length8(p)
                    length, p = length8(p)
                    strings.append(bytes(data[p:p + length]).decode('utf-8'))
                else:
                    length = u16(p)
                    p += 2
                    if length & 0x8000:
                        length = ((length & 0x7fff) << 16) | u16(p)
                        p += 2
                    strings.append(bytes(data[p:p + length * 2]).decode('utf-16-le'))
        elif kind == 258 and strings[u32(offset + header + 4)] == 'manifest':
            base, step = offset + header + u16(offset + header + 8), u16(offset + header + 10)
            for index in range(u16(offset + header + 12)):
                p = base + index * step
                name, raw, typ, value = strings[u32(p + 4)], u32(p + 8), data[p + 15], u32(p + 16)
                result[name] = (strings[raw] if raw != 0xffffffff else strings[value] if typ == 3 else value, p)
            return result
        if size < 8:
            raise ValueError('Invalid manifest chunk')
        offset += size
    raise ValueError('Manifest attributes not found')


def patch_manifest(data, old_version, new_version):
    before = manifest_attributes(data)
    assert before['package'][0] == 'com.afstudiosmedia.mtcs', before
    assert before['versionName'][0] == old_version, before
    data = bytearray(data)
    for encoding in ('utf-8', 'utf-16-le'):
        old, new = old_version.encode(encoding), new_version.encode(encoding)
        assert len(old) == len(new), 'Version strings must have equal encoded length'
        if old in data:
            assert data.count(old) == 1
            data = data.replace(old, new)
            break
    else:
        raise ValueError('Version name is not an inline string')
    struct.pack_into('<I', data, before['versionCode'][1] + 16, before['versionCode'][0] + 1)
    after = manifest_attributes(data)
    assert after['versionName'][0] == new_version
    assert after['versionCode'][0] == before['versionCode'][0] + 1
    return data


def verify(base, candidate, web):
    with zipfile.ZipFile(base) as source, zipfile.ZipFile(candidate) as output:
        for info in source.infolist():
            name = info.filename
            if name == 'AndroidManifest.xml' or name.startswith('META-INF/') or (name.startswith('assets/') and (web / name[7:]).is_file()):
                continue
            assert source.read(name) == output.read(name), 'Native entry changed: ' + name
        for path in web.rglob('*'):
            if path.is_file():
                assert path.read_bytes() == output.read('assets/' + path.relative_to(web).as_posix())
        with open(candidate, 'rb') as raw:
            for info in output.infolist():
                if info.compress_type == zipfile.ZIP_STORED:
                    raw.seek(info.header_offset + 26)
                    name_len, extra_len = struct.unpack('<HH', raw.read(4))
                    alignment = 16384 if info.filename.endswith('.so') else 4
                    assert (info.header_offset + 30 + name_len + extra_len) % alignment == 0, info.filename
        return {key: value for key, (value, _) in manifest_attributes(output.read('AndroidManifest.xml')).items()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('base', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--old-version', default='0.1.13-alpha')
    parser.add_argument('--new-version', default='0.1.14-alpha')
    parser.add_argument('--verify-only', action='store_true')
    args = parser.parse_args()
    web = Path(__file__).resolve().parents[1] / 'web'
    if not args.verify_only:
        assert args.base.resolve() != args.output.resolve()
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(args.base) as source, zipfile.ZipFile(args.output, 'w') as output:
            for info in source.infolist():
                name = info.filename
                if name.startswith('META-INF/') and (name.endswith(('.SF', '.RSA', '.DSA', '.EC')) or name == 'META-INF/MANIFEST.MF'):
                    continue
                contents = source.read(name)
                if name == 'AndroidManifest.xml':
                    contents = patch_manifest(contents, args.old_version, args.new_version)
                elif name.startswith('assets/') and (web / name[7:]).is_file():
                    contents = (web / name[7:]).read_bytes()
                entry = copy.copy(info)
                entry.extra = b''
                if entry.compress_type == zipfile.ZIP_STORED:
                    alignment = 16384 if name.endswith('.so') else 4
                    offset = output.fp.tell() + 30 + len(name.encode('utf-8'))
                    padding = (-offset) % alignment
                    if padding:
                        while padding < 6:
                            padding += alignment
                        entry.extra = struct.pack('<HHH', 0xd935, padding - 4, alignment) + bytes(padding - 6)
                output.writestr(entry, contents)
    print('PASS: native contents preserved; web assets match source; ZIP alignment verified.', verify(args.base, args.output, web))


if __name__ == '__main__':
    main()
