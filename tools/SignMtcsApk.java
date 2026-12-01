import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.Arrays;
import java.util.List;

/** Local signing only. Password and keystore must stay outside the source tree. */
public class SignMtcsApk {
    public static void main(String[] args) throws Exception {
        if (args.length != 6) throw new IllegalArgumentException("base.apk unsigned.apk output.apk keystore.p12 password-file alias");
        var previous = new ApkVerifier.Builder(new File(args[0])).build().verify();
        if (!previous.isVerified()) throw new IllegalStateException("Previous APK signature is invalid");
        char[] password = Files.readString(Path.of(args[4])).trim().toCharArray();
        var store = KeyStore.getInstance("PKCS12");
        try (var input = Files.newInputStream(Path.of(args[3]))) { store.load(input, password); }
        var key = (PrivateKey) store.getKey(args[5], password);
        Arrays.fill(password, '\0');
        var certificate = (X509Certificate) store.getCertificate(args[5]);
        if (!Arrays.equals(certificate.getEncoded(), previous.getSignerCertificates().get(0).getEncoded()))
            throw new IllegalStateException("Keystore does not match the existing MTCS installation");
        var signer = new ApkSigner.SignerConfig.Builder("mtcs-release", key, List.of(certificate)).build();
        new ApkSigner.Builder(List.of(signer)).setInputApk(new File(args[1])).setOutputApk(new File(args[2]))
            .setMinSdkVersion(26).setAlignmentPreserved(true).setLibraryPageAlignmentBytes(16384).setV1SigningEnabled(false).setV2SigningEnabled(true)
            .setV3SigningEnabled(true).setV4SigningEnabled(false).build().sign();
        var result = new ApkVerifier.Builder(new File(args[2])).build().verify();
        if (!result.isVerified() || !Arrays.equals(certificate.getEncoded(), result.getSignerCertificates().get(0).getEncoded()))
            throw new IllegalStateException("Signed update verification failed: " + result.getErrors());
        System.out.println("PASS: APK signature verified; certificate matches previous MTCS APK; v2="
            + result.isVerifiedUsingV2Scheme() + "; v3=" + result.isVerifiedUsingV3Scheme());
    }
}
