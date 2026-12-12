/**
 * Shared i18n strings. Odia and Hindi are machine drafts and MUST be reviewed by a native
 * speaker before any pilot (MASTER_PROMPT 13.2). Keys are stable; text may change.
 */
export const LANGUAGES = ['en', 'hi', 'or'] as const;
export type Language = (typeof LANGUAGES)[number];

export const NEEDS_REVIEW: Record<Language, boolean> = { en: false, hi: true, or: true };

export const strings = {
  en: {
    'banner.draft': 'Draft decision support — synthetic data only — not for clinical use.',
    'tier.RED': 'RED',
    'tier.AMBER': 'AMBER',
    'tier.GREEN': 'GREEN',
    'lock.title': 'Enter your staff code and PIN',
    'lock.staffCode': 'Staff code',
    'lock.pin': 'PIN',
    'lock.submit': 'Unlock',
    'lock.locked': 'Too many wrong PINs. Ask your supervisor or try again later.',
    'lock.wrong': 'Staff code or PIN not recognised.',
    'device.notRegistered': 'This device is not registered. Ask IT to register it.',
    'device.register': 'Register device',
    'error.network': 'No connection. Keep working on the printed form; it will be entered later.',
    'error.reportProblem': 'Report a problem',
    'print.blankForm': 'Print blank form',
    'board.fairness': "Priority patients are being seen first on doctors' advice.",
    'reason.OVERRIDE_ACTIVE_SOS_REFERRAL': 'SOS / admission referral from the hospital',
    'reason.OVERRIDE_CANCER_WITH_ACUTE_ABDOMEN': 'Cancer treatment with acute abdomen',
    'reason.OVERRIDE_SODIUM_CRITICAL': 'Very low sodium',
    'reason.OVERRIDE_LACTATE_CRITICAL': 'Very high lactate',
    'reason.OVERRIDE_NEWS2_HIGH': 'NEWS2 7 or more',
    'reason.OVERRIDE_NEWS2_SINGLE_PARAMETER_3': 'One vital sign severely abnormal',
    'reason.SCORE_RED': 'Priority score 70 or more',
    'reason.SCORE_AMBER': 'Priority score 40 to 69',
    'reason.NEWS2_MEDIUM': 'NEWS2 5 or 6',
    'reason.OBJECTIVE_SIGN': 'Objective danger sign seen',
    'reason.PAIN_HIGH_UNVERIFIED': 'Severe pain reported — nurse check due',
  },
  hi: {
    'banner.draft': 'ड्राफ्ट निर्णय सहायता — केवल कृत्रिम डेटा — नैदानिक उपयोग के लिए नहीं।',
    'tier.RED': 'लाल',
    'tier.AMBER': 'पीला',
    'tier.GREEN': 'हरा',
    'lock.title': 'अपना स्टाफ कोड और पिन डालें',
    'lock.staffCode': 'स्टाफ कोड',
    'lock.pin': 'पिन',
    'lock.submit': 'खोलें',
    'lock.locked': 'बहुत बार गलत पिन। अपने सुपरवाइज़र से पूछें या बाद में प्रयास करें।',
    'lock.wrong': 'स्टाफ कोड या पिन सही नहीं है।',
    'device.notRegistered': 'यह उपकरण पंजीकृत नहीं है। IT से पंजीकरण कराएँ।',
    'device.register': 'उपकरण पंजीकृत करें',
    'error.network': 'कनेक्शन नहीं है। छपे फ़ॉर्म पर काम जारी रखें; बाद में दर्ज किया जाएगा।',
    'error.reportProblem': 'समस्या बताएँ',
    'print.blankForm': 'खाली फ़ॉर्म छापें',
    'board.fairness': 'डॉक्टरों की सलाह पर गंभीर मरीज़ों को पहले देखा जा रहा है।',
    'reason.OVERRIDE_ACTIVE_SOS_REFERRAL': 'अस्पताल से SOS / भर्ती रेफ़रल',
    'reason.OVERRIDE_CANCER_WITH_ACUTE_ABDOMEN': 'कैंसर उपचार के साथ तीव्र पेट समस्या',
    'reason.OVERRIDE_SODIUM_CRITICAL': 'सोडियम बहुत कम',
    'reason.OVERRIDE_LACTATE_CRITICAL': 'लैक्टेट बहुत अधिक',
    'reason.OVERRIDE_NEWS2_HIGH': 'NEWS2 7 या अधिक',
    'reason.OVERRIDE_NEWS2_SINGLE_PARAMETER_3': 'एक जीवन-संकेत बहुत असामान्य',
    'reason.SCORE_RED': 'प्राथमिकता अंक 70 या अधिक',
    'reason.SCORE_AMBER': 'प्राथमिकता अंक 40 से 69',
    'reason.NEWS2_MEDIUM': 'NEWS2 5 या 6',
    'reason.OBJECTIVE_SIGN': 'खतरे का स्पष्ट लक्षण',
    'reason.PAIN_HIGH_UNVERIFIED': 'तेज़ दर्द बताया गया — नर्स जाँच बाकी',
  },
  or: {
    'banner.draft': 'ଡ୍ରାଫ୍ଟ ନିଷ୍ପତ୍ତି ସହାୟତା — କେବଳ କୃତ୍ରିମ ତଥ୍ୟ — ଚିକିତ୍ସା ବ୍ୟବହାର ପାଇଁ ନୁହେଁ।',
    'tier.RED': 'ଲାଲ',
    'tier.AMBER': 'ହଳଦିଆ',
    'tier.GREEN': 'ସବୁଜ',
    'lock.title': 'ଆପଣଙ୍କ ଷ୍ଟାଫ କୋଡ ଓ ପିନ ଦିଅନ୍ତୁ',
    'lock.staffCode': 'ଷ୍ଟାଫ କୋଡ',
    'lock.pin': 'ପିନ',
    'lock.submit': 'ଖୋଲନ୍ତୁ',
    'lock.locked': 'ଅନେକ ଥର ଭୁଲ ପିନ। ସୁପରଭାଇଜରଙ୍କୁ ପଚାରନ୍ତୁ କିମ୍ବା ପରେ ଚେଷ୍ଟା କରନ୍ତୁ।',
    'lock.wrong': 'ଷ୍ଟାଫ କୋଡ କିମ୍ବା ପିନ ଠିକ ନୁହେଁ।',
    'device.notRegistered': 'ଏହି ଉପକରଣ ପଞ୍ଜିକୃତ ନୁହେଁ। IT ଦ୍ୱାରା ପଞ୍ଜିକରଣ କରାନ୍ତୁ।',
    'device.register': 'ଉପକରଣ ପଞ୍ଜିକରଣ',
    'error.network': 'ସଂଯୋଗ ନାହିଁ। ଛପା ଫର୍ମରେ କାମ ଜାରି ରଖନ୍ତୁ; ପରେ ଏଣ୍ଟ୍ରି ହେବ।',
    'error.reportProblem': 'ସମସ୍ୟା ଜଣାନ୍ତୁ',
    'print.blankForm': 'ଖାଲି ଫର୍ମ ଛାପନ୍ତୁ',
    'board.fairness': 'ଡାକ୍ତରଙ୍କ ପରାମର୍ଶରେ ଗୁରୁତର ରୋଗୀଙ୍କୁ ପ୍ରଥମେ ଦେଖାଯାଉଛି।',
    'reason.OVERRIDE_ACTIVE_SOS_REFERRAL': 'ହସ୍ପିଟାଲରୁ SOS / ଭର୍ତ୍ତି ରେଫରାଲ',
    'reason.OVERRIDE_CANCER_WITH_ACUTE_ABDOMEN': 'କର୍କଟ ଚିକିତ୍ସା ସହ ତୀବ୍ର ପେଟ ସମସ୍ୟା',
    'reason.OVERRIDE_SODIUM_CRITICAL': 'ସୋଡିୟମ ବହୁତ କମ',
    'reason.OVERRIDE_LACTATE_CRITICAL': 'ଲାକ୍ଟେଟ ବହୁତ ଅଧିକ',
    'reason.OVERRIDE_NEWS2_HIGH': 'NEWS2 7 କିମ୍ବା ଅଧିକ',
    'reason.OVERRIDE_NEWS2_SINGLE_PARAMETER_3': 'ଗୋଟିଏ ଜୀବନ-ସଙ୍କେତ ବହୁତ ଅସ୍ୱାଭାବିକ',
    'reason.SCORE_RED': 'ପ୍ରାଥମିକତା ସ୍କୋର 70 କିମ୍ବା ଅଧିକ',
    'reason.SCORE_AMBER': 'ପ୍ରାଥମିକତା ସ୍କୋର 40 ରୁ 69',
    'reason.NEWS2_MEDIUM': 'NEWS2 5 କିମ୍ବା 6',
    'reason.OBJECTIVE_SIGN': 'ବିପଦର ସ୍ପଷ୍ଟ ଲକ୍ଷଣ',
    'reason.PAIN_HIGH_UNVERIFIED': 'ତୀବ୍ର ଯନ୍ତ୍ରଣା ଜଣାଯାଇଛି — ନର୍ସ ଯାଞ୍ଚ ବାକି',
  },
} as const satisfies Record<Language, Record<string, string>>;

export type StringKey = keyof (typeof strings)['en'];

export function t(lang: Language, key: StringKey): string {
  return strings[lang][key];
}
