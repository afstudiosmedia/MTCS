import {isServedOutcome} from './model.mjs';
export function affidavitDefaults(item, profile = {}) {
  const attempts = [...item.attempts].sort((a,b)=>Date.parse(a.when)-Date.parse(b.when));
  const selected = attempts.at(-1);
  return {
    attempts,
    attemptId: selected?.id || '',
    court: item.court || '',
    address: item.address || '',
    documents: item.documentType || item.type || '',
    server: profile.name || '',
    serverAddress: profile.address || '',
    notary: true,
  };
}

export function affidavitTitle(attempt) {
  return isServedOutcome(attempt.outcome) ? 'Affidavit of Service' : 'Affidavit of Attempted Service';
}
