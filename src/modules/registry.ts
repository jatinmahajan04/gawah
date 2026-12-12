// The complaint modules Gawah knows. A module is data: how the router recognises it, what it asks, which
// rules it checks and where it goes. Adding a complaint type means adding an entry here, not new flow code.
import { QUESTIONS } from '../parse/slots';
import { RULE_TEXT } from '../rules';

export type ModuleStatus = 'active' | 'reserve' | 'general';

export type ModuleField = { id: string; ask: string; parser?: 'date' | 'number' | 'yesno' | 'text'; optional?: boolean };
export type ModuleRule = { id: string; hi: string; en: string; basis: string };
export type Destination = { hi: string; en: string };

export type ModuleDef = {
  id: string;
  status: ModuleStatus;
  titleHi: string;
  titleEn: string;
  /** Phrases (Hindi, Hinglish, English) that point to this module. */
  triggers: string[];
  fields: ModuleField[];
  rules: ModuleRule[];
  /** Where a verified complaint goes, in order. Never the party complained about. */
  route: Destination[];
};

const LOAN: ModuleDef = {
  id: 'loan-recovery',
  status: 'active',
  titleHi: 'लोन वसूली में परेशानी',
  titleEn: 'Loan recovery harassment',
  triggers: [
    'लोन', 'loan', 'ईएमआई', 'emi', 'किस्त', 'क़िस्त', 'kist', 'qist', 'कर्ज', 'कर्ज़', 'karz', 'karza', 'उधार', 'udhar',
    'एजेंट', 'agent', 'वसूली', 'vasooli', 'recovery', 'रिकवरी', 'फाइनेंस', 'फ़ाइनेंस', 'finance', 'माइक्रोफाइनेंस',
    'microfinance', 'समूह लोन', 'ग्रुप लोन', 'group loan', 'कंपनी वाले', 'बैंक वाले', 'पैसे वापस', 'पैसा वापस',
    'रुपये वापस', 'पैसे लौटा', 'बकाया', 'paise wapas', 'paisa wapas', 'return money', 'return the money',
  ],
  fields: [
    { id: 'lender', ask: QUESTIONS.lender, parser: 'text' },
    { id: 'datetime', ask: QUESTIONS.datetime, parser: 'date' },
    { id: 'agentSaid', ask: QUESTIONS.agentSaid, parser: 'text' },
    { id: 'familyContacted', ask: QUESTIONS.familyContacted, parser: 'yesno' },
  ],
  rules: ([1, 2, 3, 4] as const).map((id) => ({
    id: `rbi-${id}`,
    hi: RULE_TEXT[id].hi,
    en: RULE_TEXT[id].en,
    basis: 'RBI recovery-conduct rules (microfinance directions; 12 Aug 2022 circular for other loans)',
  })),
  route: [
    { hi: 'RBI लोकपाल (शिकायत पोर्टल)', en: 'RBI Ombudsman (CMS)' },
    { hi: 'माइक्रोफाइनेंस SRO (MFIN, सा-धन)', en: 'Microfinance SRO (MFIN, Sa-Dhan)' },
  ],
};

// Reserve: complete and recognised by the router, not switched on for filing yet.
const RATION: ModuleDef = {
  id: 'pds-ration',
  status: 'reserve',
  titleHi: 'राशन दुकान',
  titleEn: 'Ration shop (PDS)',
  triggers: [
    'राशन', 'ration', 'कोटेदार', 'kotedar', 'कोटा', 'राशन कार्ड', 'ration card', 'अनाज', 'anaj', 'गेहूं', 'गेहूँ',
    'चावल', 'pds', 'सरकारी दुकान', 'राशन दुकान', 'राशन वाले', 'कम तौला', 'तौल',
  ],
  fields: [
    { id: 'shop', ask: 'किस राशन दुकान की बात है?', parser: 'text' },
    { id: 'when', ask: 'किस महीने की बात है?', parser: 'date' },
    { id: 'issue', ask: 'क्या हुआ? अनाज नहीं मिला या कम मिला?', parser: 'text' },
    { id: 'amount', ask: 'कितना मिलना था और कितना मिला?', parser: 'number', optional: true },
  ],
  rules: [
    { id: 'denied', hi: 'हक़ का अनाज देने से मना नहीं', en: 'No denial of entitled grain', basis: 'National Food Security Act, 2013' },
    { id: 'short', hi: 'कम तौल नहीं', en: 'No short weighing', basis: 'National Food Security Act, 2013' },
    { id: 'bribe', hi: 'अनाज के बदले पैसे नहीं', en: 'No money demanded for grain', basis: 'National Food Security Act, 2013' },
  ],
  route: [
    { hi: 'ज़िला शिकायत निवारण अधिकारी', en: 'District Grievance Redressal Officer' },
    { hi: 'राज्य खाद्य आयोग', en: 'State Food Commission' },
  ],
};

// General: anything no module covers yet. Saved, and pointed to the public grievance route.
const GENERAL: ModuleDef = {
  id: 'general',
  status: 'general',
  titleHi: 'सरकारी विभाग',
  titleEn: 'Other public grievance',
  triggers: [
    'बिजली', 'bijli', 'light', 'लाइट', 'पानी', 'pani', 'सड़क', 'sadak', 'नाली', 'कूड़ा', 'kachra', 'कचरा', 'थाना', 'थाने',
    'thana', 'रिपोर्ट नहीं लिखी', 'अस्पताल', 'hospital', 'पेंशन', 'pension', 'नरेगा', 'मनरेगा', 'nrega', 'मजदूरी',
    'स्कूल', 'school', 'ट्रैफिक', 'traffic', 'गैस', 'सिलेंडर',
  ],
  fields: [{ id: 'text', ask: 'क्या हुआ?', parser: 'text' }],
  rules: [],
  route: [{ hi: 'सरकारी शिकायत पोर्टल (CPGRAMS या राज्य पोर्टल)', en: 'CPGRAMS or the state grievance portal' }],
};

export const MODULES: ModuleDef[] = [LOAN, RATION, GENERAL];

export const moduleById = (id: string): ModuleDef => MODULES.find((m) => m.id === id) ?? GENERAL;
