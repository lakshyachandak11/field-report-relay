export interface BengaluruLocation {
  pincode: string;
  areas: readonly string[];
  label: string;
}

export interface BengaluruCoords {
  lat: number;
  lng: number;
}

export function formatBengaluruLocationLabel(
  pincode: string,
  areas: readonly string[],
): string {
  return `${pincode} - ${areas.join(", ")}`;
}

function entry(pincode: string, areas: readonly string[]): BengaluruLocation {
  return {
    pincode,
    areas,
    label: formatBengaluruLocationLabel(pincode, areas),
  };
}

export const BENGALURU_LOCATIONS: readonly BengaluruLocation[] = [
  entry("560001", ["MG Road", "Cubbon Park", "Vidhana Soudha", "Raj Bhavan"]),
  entry("560002", ["Bangalore City", "Kalasipalyam", "KR Market", "Avenue Road"]),
  entry("560003", ["Malleshwaram", "Palace Guttahalli", "Vyalikaval"]),
  entry("560004", ["Basavanagudi", "Lalbagh", "Mavalli", "Shankarapuram", "VV Puram"]),
  entry("560005", ["Frazer Town", "Cooke Town", "Cox Town", "Richards Town"]),
  entry("560006", ["JC Nagar", "Munireddypalya", "Matadahalli"]),
  entry("560007", ["Air Force Hospital", "Agram"]),
  entry("560008", ["Halasuru (Ulsoor)", "Jogupalya", "Cambridge Layout", "Someshwarpura"]),
  entry("560009", ["KG Road", "Gandhinagar", "Majestic"]),
  entry("560010", ["Rajajinagar (1st to 6th Block)", "Prakash Nagar", "Milk Colony"]),
  entry("560011", ["Jayanagar (1st to 4th Block)", "Madhavan Park"]),
  entry("560012", ["Science Institute (IISc)", "Sadashivanagar"]),
  entry("560013", ["Jalahalli", "Jalahalli West"]),
  entry("560014", ["Jalahalli East", "Air Force Station Jalahalli"]),
  entry("560015", ["Bahubali Nagar", "Sharadamba Nagar"]),
  entry("560016", ["Dooravani Nagar", "Ramamurthy Nagar", "ITI Colony"]),
  entry("560017", ["Vimanapura", "HAL", "Murugeshpalya", "Konena Agrahara"]),
  entry("560018", ["Chamrajpet", "Azad Nagar", "Raghavendra Colony"]),
  entry("560019", ["Gavipuram", "Hanumanthanagar", "Kempegowda Nagar"]),
  entry("560020", ["Seshadripuram", "Kumara Park West", "Nehru Nagar"]),
  entry("560021", ["Srirampuram", "Gayathri Nagar", "Okalipuram"]),
  entry("560022", ["Yeshwanthpur", "Goraguntepalya", "Subedarpalya"]),
  entry("560023", ["Magadi Road", "Agrahara Dasarahalli", "Cholourpalya"]),
  entry("560024", ["Hebbal", "Kempapura", "Dasarahalli (Hebbal)"]),
  entry("560025", ["Richmond Town", "Langford Town", "Shanti Nagar", "Residency Road"]),
  entry("560026", ["Deepanjali Nagar", "Bapuji Nagar", "Mysore Road", "Nayandahalli"]),
  entry("560027", ["Wilson Garden", "Sampangi Rama Nagar", "Hombegowda Nagar"]),
  entry("560028", ["Tyagarajanagar", "Yediyur"]),
  entry("560029", ["Dharmaram College", "Tavarekere", "Bhavani Nagar", "Gurappanapalya"]),
  entry("560030", ["Adugodi", "Lakkasandra", "Audugodi Police Quarters"]),
  entry("560032", ["RT Nagar", "Ganganagar", "Sultanpalya", "Manorayanapalya"]),
  entry("560033", ["Maruthi Sevanagar", "Banaswadi (Old)", "Jeevanahalli"]),
  entry("560034", ["Koramangala (1st, 3rd, 4th, 5th, 6th, 7th, 8th Blocks)", "Jakkasandra"]),
  entry("560035", ["Carmelaram", "Sarjapur Road (parts)", "Doddakannelli", "Kaikondrahalli"]),
  entry("560036", ["Krishnarajapuram (KR Puram)", "Devasandra", "Battarahalli"]),
  entry("560037", ["Marathahalli", "Kundalahalli", "Doddanekundi", "Munnekolala"]),
  entry("560038", ["Indiranagar (1st & 2nd Stage)", "HAL 2nd Stage", "Defence Colony"]),
  entry("560039", ["Nayandahalli", "Pantharapalya"]),
  entry("560040", ["Vijayanagar", "Chandra Layout", "RPC Layout", "Attiguppe"]),
  entry("560041", ["Jayanagar (4th T Block, 9th Block)", "Tilak Nagar", "Swagath Road"]),
  entry("560042", ["Sivan Chetty Gardens", "Bharathi Nagar", "Commercial Street"]),
  entry("560043", ["Banaswadi", "Kalyan Nagar", "HRBR Layout", "Horamavu", "Kammanahalli"]),
  entry("560045", ["Arabic College", "Nagawara", "Kadugondanahalli (KG Halli)", "Venkateshpura"]),
  entry("560046", ["Benson Town", "Jayamahal", "Nandi Durga Road"]),
  entry("560047", ["Vivek Nagar", "Ejipura", "Neelasandra", "Austin Town"]),
  entry("560048", ["Mahadevapura", "Hoodi", "Garudacharpalya", "Singayyanapalya"]),
  entry("560049", ["Virgonagar", "Bhattarahalli", "Medahalli", "Avalahalli"]),
  entry("560050", ["Banashankari (1st Stage, 3rd Stage)", "Ashok Nagar", "Srinagar", "Kathriguppe"]),
  entry("560051", ["HKP Road", "Shivajinagar"]),
  entry("560052", ["Vasanth Nagar", "Cunningham Road", "Palace Road"]),
  entry("560053", ["Chickpet", "Balepet", "Mamulpet", "Cottonpet"]),
  entry("560054", ["Mathikere", "Gokula", "MS Ramaiah Nagar", "BEL Road"]),
  entry("560055", ["Mahalakshmi Layout", "Nandini Layout"]),
  entry("560056", ["Bangalore University", "Gnana Bharathi", "Mallathahalli", "Ullal"]),
  entry("560057", ["Peenya (1st & 2nd Stage)", "Dasarahalli (Tumkur Road)", "T Dasarahalli"]),
  entry("560058", ["Peenya Small Industries", "Laggere", "Hegganahalli"]),
  entry("560059", ["RV Niketan", "Pattanagere", "Mylasandra"]),
  entry("560060", ["Kengeri", "Kengeri Satellite Town", "Kommaghatta"]),
  entry("560061", ["Subramanyapura", "Chikkalasandra", "Uttarahalli", "Gubbalala"]),
  entry("560062", ["Doddakallasandra", "Konanakunte", "Vasanthapura", "Anjanapura"]),
  entry("560063", ["Yelahanka Air Force Station", "Bagalur Cross"]),
  entry("560064", ["Yelahanka", "Yelahanka New Town", "Attur Layout", "Kogilu"]),
  entry("560065", ["GKVK", "Jakkur", "Amruthahalli", "Allalasandra"]),
  entry("560066", ["Whitefield", "ITPL", "Nallurhalli", "Siddapura", "Ramagondanahalli"]),
  entry("560067", ["Kadugodi", "Belathur", "Kannamangala", "Seegehalli"]),
  entry("560068", ["Bommanahalli", "Madiwala", "Roopena Agrahara", "Hongasandra", "Begur"]),
  entry("560069", ["Jayanagar East", "Byrasandra"]),
  entry("560070", ["Banashankari 2nd Stage", "Padmanabhanagar", "Yarab Nagar"]),
  entry("560071", ["Domlur", "EGL", "Amarjyothi Layout"]),
  entry("560072", ["Nagarbhavi (1st & 2nd Stage)", "Papareddypalya", "Annapoorneshwari Nagar"]),
  entry("560073", ["Bagalagunte", "Chikkabanavara", "Hesaraghatta Road", "Nagasandra"]),
  entry("560074", ["Kumbalgodu", "Kambipura"]),
  entry("560075", ["New Thippasandra", "GM Palya", "Jeevan Bima Nagar", "HAL 3rd Stage"]),
  entry("560076", ["Bannerghatta Road", "BTM 2nd Stage", "Bilekahalli", "Arekere", "Hulimavu"]),
  entry("560077", ["Kothanur", "Hennur", "Geddalahalli", "Gubbi Cross"]),
  entry("560078", ["JP Nagar (1st to 8th Phase)", "Kumaraswamy Layout", "Yelachenahalli", "Puttenahalli"]),
  entry("560079", ["Basaveshwaranagar", "Kamakshipalya", "KHB Colony"]),
  entry("560080", ["Sadashivanagar (Upper Palace Orchards)", "Armane Nagar"]),
  entry("560082", ["Jayanagar (5th, 6th, 7th, 8th Blocks)", "Sangam Circle"]),
  entry("560083", ["Bannerghatta", "Gottigere", "Kalena Agrahara", "Kammanahalli (BG Road)"]),
  entry("560084", ["St. Thomas Town", "Kacharkanahalli", "Lingarajapuram"]),
  entry("560085", ["Banashankari 3rd Stage (IT Colony)", "Hosakerehalli", "Girinagar", "Ittamadu"]),
  entry("560086", ["Mahalakshmipuram", "West of Chord Road", "Kurubarahalli"]),
  entry("560087", ["Varthur", "Gunjur", "Balagere", "Panathur"]),
  entry("560090", ["Tarabanahalli", "Chikkajala"]),
  entry("560091", ["Viswaneedam", "Herohalli", "Byadarahalli", "Sunkadakatte"]),
  entry("560092", ["Sahakara Nagar", "Kodigehalli", "Byatarayanapura", "Bhadrappa Layout"]),
  entry("560093", ["CV Raman Nagar", "Kaggadasapura", "Nagavarapalya"]),
  entry("560094", ["Sanjay Nagar", "RMV 2nd Stage", "Dollars Colony", "Geddalahalli"]),
  entry("560095", ["Koramangala (2nd Block, ST Bed)", "Madiwala (parts)"]),
  entry("560096", ["Nandini Layout (parts)", "Krishnananda Nagar"]),
  entry("560097", ["Vidyaranyapura", "Tindlu", "Doddabommasandra"]),
  entry("560098", ["Rajarajeshwari Nagar (RR Nagar)", "BEML Layout", "Halagevaderahalli"]),
  entry("560099", ["Bommasandra", "Hebbagodi", "Chandapura", "Muthanallur"]),
  entry("560100", ["Electronic City (Phase 1 & 2)", "Konappana Agrahara", "Doddathoguru"]),
  entry("560102", ["HSR Layout (Sectors 1 to 7)", "Agara", "Parangipalya"]),
  entry("560103", ["Bellandur", "Devarabisanahalli", "Kariyammana Agrahara", "Ibblur"]),
  entry("560104", ["Hampi Nagar", "Vijayanagar 2nd Stage"]),
  entry("560105", ["Jigani", "Hennagara"]),
  entry("560107", ["Soladevanahalli", "Achitnagar"]),
  entry("560108", ["Thalaghattapura", "Raghuvanahalli", "Vajarahalli"]),
  entry("560110", ["Kudlu", "Kudlu Gate", "Singasandra", "Harlur"]),
  entry("562106", ["Anekal"]),
  entry("562107", ["Attibele"]),
  entry("562110", ["Devanahalli", "Kempegowda International Airport (KIAL)"]),
  entry("562114", ["Hoskote"]),
  entry("562123", ["Nelamangala"]),
  entry("562125", ["Sarjapur"]),
];

const BY_PINCODE = new Map<string, BengaluruLocation>(
  BENGALURU_LOCATIONS.map((loc) => [loc.pincode, loc]),
);

const KNOWN_PINCODE_COORDS: Record<string, BengaluruCoords> = {
  "560001": { lat: 12.9756, lng: 77.6066 },
  "560002": { lat: 12.9634, lng: 77.5775 },
  "560003": { lat: 13.0031, lng: 77.5643 },
  "560004": { lat: 12.9406, lng: 77.5738 },
  "560005": { lat: 12.9968, lng: 77.613 },
  "560008": { lat: 12.9817, lng: 77.6286 },
  "560009": { lat: 12.9767, lng: 77.5713 },
  "560010": { lat: 12.9982, lng: 77.553 },
  "560011": { lat: 12.9299, lng: 77.5838 },
  "560016": { lat: 13.0163, lng: 77.6785 },
  "560017": { lat: 12.9569, lng: 77.6562 },
  "560022": { lat: 13.0285, lng: 77.5406 },
  "560024": { lat: 13.0358, lng: 77.597 },
  "560025": { lat: 12.9667, lng: 77.6011 },
  "560032": { lat: 13.0247, lng: 77.5948 },
  "560034": { lat: 12.9352, lng: 77.6245 },
  "560035": { lat: 12.9114, lng: 77.6946 },
  "560036": { lat: 13.0012, lng: 77.696 },
  "560037": { lat: 12.9592, lng: 77.6974 },
  "560038": { lat: 12.9784, lng: 77.6408 },
  "560040": { lat: 12.9719, lng: 77.5326 },
  "560041": { lat: 12.9225, lng: 77.5934 },
  "560043": { lat: 13.0185, lng: 77.6438 },
  "560048": { lat: 12.9922, lng: 77.7016 },
  "560050": { lat: 12.9389, lng: 77.5588 },
  "560064": { lat: 13.1007, lng: 77.5963 },
  "560066": { lat: 12.9698, lng: 77.75 },
  "560068": { lat: 12.9056, lng: 77.6229 },
  "560070": { lat: 12.9255, lng: 77.5698 },
  "560071": { lat: 12.961, lng: 77.6387 },
  "560076": { lat: 12.8935, lng: 77.6018 },
  "560078": { lat: 12.9063, lng: 77.5857 },
  "560085": { lat: 12.9293, lng: 77.5476 },
  "560092": { lat: 13.0622, lng: 77.5871 },
  "560095": { lat: 12.9348, lng: 77.6305 },
  "560098": { lat: 12.9149, lng: 77.5206 },
  "560100": { lat: 12.8452, lng: 77.6602 },
  "560102": { lat: 12.9116, lng: 77.6389 },
  "560103": { lat: 12.926, lng: 77.6762 },
  "562110": { lat: 13.2473, lng: 77.7126 },
  "562125": { lat: 12.8606, lng: 77.7866 },
};

const BENGALURU_CENTER: BengaluruCoords = { lat: 12.9716, lng: 77.5946 };

export function findLocationByPincode(pincode: string): BengaluruLocation | undefined {
  return BY_PINCODE.get(pincode.trim());
}

export function getAreasByPincode(pincode: string): readonly string[] {
  return findLocationByPincode(pincode)?.areas ?? [];
}

export function parseLocationParts(location: string): {
  pincode: string | null;
  areaText: string;
} {
  const trimmed = location.trim();
  const match = /^(\d{6})\s*-\s*(.+)$/.exec(trimmed);
  if (match && match[1] && match[2]) {
    return { pincode: match[1], areaText: match[2].trim() };
  }
  const justPin = /^(\d{6})$/.exec(trimmed);
  if (justPin && justPin[1]) {
    const found = findLocationByPincode(justPin[1]);
    return {
      pincode: justPin[1],
      areaText: found ? found.areas.join(", ") : trimmed,
    };
  }
  return { pincode: null, areaText: trimmed };
}

export function searchBengaluruLocations(query: string): BengaluruLocation[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...BENGALURU_LOCATIONS];

  const exactPinMatches: BengaluruLocation[] = [];
  const prefixMatches: BengaluruLocation[] = [];
  const substringMatches: BengaluruLocation[] = [];

  for (const loc of BENGALURU_LOCATIONS) {
    const pin = loc.pincode.toLowerCase();
    const areaLower = loc.areas.map((a) => a.toLowerCase());
    if (pin === normalized) {
      exactPinMatches.push(loc);
    } else if (
      pin.startsWith(normalized) ||
      areaLower.some((a) => a.startsWith(normalized))
    ) {
      prefixMatches.push(loc);
    } else if (
      pin.includes(normalized) ||
      loc.label.toLowerCase().includes(normalized)
    ) {
      substringMatches.push(loc);
    }
  }

  return [...exactPinMatches, ...prefixMatches, ...substringMatches];
}

export function matchesLocationFilter(location: string, query: string): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;
  if (location.toLowerCase().includes(normalized)) return true;
  const { pincode } = parseLocationParts(location);
  if (pincode) {
    const entryByPin = findLocationByPincode(pincode);
    if (entryByPin && entryByPin.label.toLowerCase().includes(normalized)) {
      return true;
    }
  }
  return false;
}

export function resolveBengaluruCoords(location: string): BengaluruCoords {
  const { pincode } = parseLocationParts(location);
  if (pincode) {
    const known = KNOWN_PINCODE_COORDS[pincode];
    if (known) return known;
    const numeric = Number(pincode);
    if (Number.isFinite(numeric)) {
      const offset = numeric - 560000;
      const latOffset = ((offset % 19) - 9) * 0.008;
      const lngOffset = (((Math.floor(offset / 19)) % 19) - 9) * 0.008;
      return {
        lat: Number((BENGALURU_CENTER.lat + latOffset).toFixed(4)),
        lng: Number((BENGALURU_CENTER.lng + lngOffset).toFixed(4)),
      };
    }
  }

  const lower = location.trim().toLowerCase();
  const matched = BENGALURU_LOCATIONS.find(
    (loc) =>
      loc.label.toLowerCase() === lower ||
      loc.areas.some((a) => a.toLowerCase() === lower),
  );
  if (matched) {
    return resolveBengaluruCoords(matched.pincode);
  }
  return BENGALURU_CENTER;
}
