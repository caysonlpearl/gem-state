export const powersportsTypes = {
  "Street bike": [
    "Adventure",
    "Classic",
    "Cruiser",
    "Dual sport",
    "MiniMOTO",
    "Naked",
    "Sport",
    "Sport touring",
    "Standard",
    "Touring",
  ],
  "Dirt bike": ["Enduro", "Motocross", "Trail", "Trials", "Youth"],
  Scooter: ["Commuter", "Maxi scooter", "Moped"],
  ATV: ["Sport", "Utility", "Youth"],
  "Side-by-side": ["Recreation", "Sport", "Utility", "Youth"],
  Snowmobile: ["Crossover", "Mountain", "Trail", "Utility", "Youth"],
  "Personal watercraft": ["Performance", "Recreation", "Stand-up", "Touring"],
  "Golf cart": ["Electric", "Gas"],
  "E-bike": ["Commuter", "Mountain", "Folding", "Cargo"],
  "Personal transporter": ["Electric scooter", "Self-balancing"],
  "Off-road buggy": ["Recreation", "Sport", "Youth"],
  "Motorcycle trailer": ["Enclosed", "Open", "Single axle"],
} as const;

export type PowersportsType = keyof typeof powersportsTypes;
export const powersportsTypeOptions = Object.keys(powersportsTypes) as PowersportsType[];
export const motorcycleTypes: readonly PowersportsType[] = ["Street bike", "Dirt bike", "Scooter"];
export const powersportsDriveTypes = [
  "Chain",
  "Belt",
  "Shaft",
  "2WD",
  "AWD",
  "4WD",
  "Selectable 2WD/4WD",
  "Jet drive",
  "Track",
] as const;
export const powersportsTransmissions = [
  "Automatic",
  "Manual",
  "CVT",
  "DCT",
  "Semi-automatic",
  "Single-speed",
  "Direct drive",
] as const;

export function isPowersportsCategory(category?: string | null) {
  return category === "powersports" || category === "motorcycles";
}

export function categoryForPowersportsType(type: PowersportsType) {
  if (type === "Motorcycle trailer") return "trailers";
  return motorcycleTypes.includes(type) ? "motorcycles" : "powersports";
}

export function normalizePowersportsType(input: string): PowersportsType | undefined {
  const value = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (/\btrailer(?:s)?\b/.test(value)) return "Motorcycle trailer";
  if (/\bgolf carts?\b/.test(value)) return "Golf cart";
  if (/\b(e bikes?|ebikes?|electric bicycl(?:e|es)|electric bikes?)\b/.test(value)) return "E-bike";
  if (/\bpersonal transporters?\b/.test(value)) return "Personal transporter";
  if (/\b(scooters?|mopeds?)\b/.test(value)) return "Scooter";
  if (
    /\b(side (?:by|x) side|sxs|utvs?|utility task vehicle|utility terrain vehicle|rzr|talon)\b/.test(
      value,
    )
  )
    return "Side-by-side";
  if (/\b(atvs?|all terrain vehicles?|quads?)\b/.test(value)) return "ATV";
  if (/\b(snowmobiles?|snow machines?|snow machines)\b/.test(value)) return "Snowmobile";
  if (/\b(personal watercraft|pwc|jet skis?|sea doo|waverunners?)\b/.test(value))
    return "Personal watercraft";
  if (/\b(bugg(?:y|ies)|go karts?)\b/.test(value)) return "Off-road buggy";
  if (/\b(dirt bikes?|motocross|enduro|trials|off road motorcycles?|trail bikes?)\b/.test(value))
    return "Dirt bike";
  if (
    /\b(street bikes?|motorcycles?|cruisers?|v twin|dual sports?|touring|adventure bikes?|supersport)\b/.test(
      value,
    )
  )
    return "Street bike";
  return undefined;
}

export function normalizePowersportsSubtype(type: PowersportsType, input: string) {
  const value = input.trim();
  if (!value) return "";
  const aliases: Record<string, string> = {
    "adventure bike": "Adventure",
    "super sport": "Sport",
    "touring bike": "Touring",
  };
  const key = value.toLowerCase();
  const comparable = Object.hasOwn(aliases, key) ? aliases[key].toLowerCase() : key;
  const exact = (powersportsTypes[type] as readonly string[]).find(
    (entry) => entry.toLowerCase() === comparable,
  );
  if (exact) return exact;
  if (/rec(?:reation)?[\s/]+utility|work\s*(?:&|and)\s*play/i.test(value)) return "Utility";
  return value.slice(0, 80);
}

// These model families are browse suggestions. Exact labels from listings and
// feeds are retained even when a family, model year, or trim is absent here.
type ModelFamilies = Partial<Record<PowersportsType, string>>;
const catalog: Record<string, ModelFamilies> = {
  Honda: {
    "Street bike":
      "Africa Twin|CB300R|CB500F|CB500X|CB650R|CB750 Hornet|CB1000 Hornet|CBR300R|CBR500R|CBR600RR|CBR650R|CBR1000RR|CBR1000RR-R Fireblade SP|CRF300L|CRF300L Rally|Gold Wing|Gold Wing Tour|Grom|Monkey|NC750X|NX500|NT1100|Rebel 300|Rebel 500|Rebel 1100|SCL500|Shadow Aero|Shadow Phantom|Super Cub C125|Trail125|Transalp",
    "Dirt bike":
      "CRF50F|CRF110F|CRF125F|CRF150R|CRF230F|CRF250F|CRF250R|CRF250RX|CRF250X|CRF300F|CRF450R|CRF450RX|CRF450RL|CRF450X|Montesa Cota 4RT|Montesa Cota 301RR|XR50R|XR70R|XR100R|XR200R|XR250R|XR400R|XR600R|XR650R",
    Scooter: "ADV150|ADV160|Elite|Metropolitan|PCX|Ruckus|Silver Wing",
    ATV: "FourTrax|FourTrax Foreman|FourTrax Foreman Rubicon|FourTrax Rancher|FourTrax Recon|FourTrax Rincon|TRX90X|TRX250X|TRX400EX|TRX450R|TRX700XX",
    "Side-by-side":
      "Pioneer 500|Pioneer 520|Pioneer 700|Pioneer 700-4|Pioneer 1000|Pioneer 1000-5|Pioneer 1000-6|Talon 1000R|Talon 1000X|Talon 1000X-4",
    "Personal watercraft":
      "AquaTrax F-12|AquaTrax F-12X|AquaTrax F-15|AquaTrax F-15X|AquaTrax R-12X",
  },
  Yamaha: {
    "Street bike":
      "Bolt|FJR1300|MT-03|MT-07|MT-09|MT-10|Tracer 9|Ténéré 700|V Star|XSR700|XSR900|XT250|YZF-R1|YZF-R3|YZF-R6|YZF-R7|YZF-R9",
    "Dirt bike":
      "PW50|TT-R50E|TT-R110E|TT-R125LE|TT-R230|WR250F|WR450F|YZ65|YZ85|YZ125|YZ250|YZ250F|YZ250FX|YZ450F|YZ450FX",
    Scooter: "XMAX|Zuma 125",
    ATV: "Grizzly|Kodiak|Raptor 90|Raptor 110|Raptor 700|Raptor 700R|YFZ450R",
    "Side-by-side": "Viking|Wolverine RMAX2|Wolverine RMAX4|Wolverine X2|Wolverine X4|YXZ1000R",
    Snowmobile: "Apex|Mountain Max|Phazer|Sidewinder|SR Viper|Transporter|VK Professional",
    "Personal watercraft":
      "EX|FX Cruiser|FX HO|FX SVHO|GP HO|GP SVHO|JetBlaster|SuperJet|VX|VX Cruiser|WaveRunner",
  },
  Kawasaki: {
    "Street bike":
      "Eliminator|Ninja 400|Ninja 500|Ninja 650|Ninja 1000SX|Ninja ZX-4RR|Ninja ZX-6R|Ninja ZX-10R|Ninja H2|Versys 300|Versys 650|Versys 1000|Vulcan S|Vulcan 900|Z400|Z500|Z650|Z900|Z H2|KLR650|KLX230",
    "Dirt bike": "KLX110R|KLX140R|KLX230R|KLX300R|KX65|KX85|KX112|KX250|KX250X|KX450|KX450X",
    ATV: "Brute Force 300|Brute Force 450|Brute Force 750|KFX50|KFX90",
    "Side-by-side": "Mule SX|Mule Pro-FX|Mule Pro-FXT|Mule Pro-MX|Teryx|Teryx4|Teryx KRX 1000",
    "Personal watercraft": "Jet Ski SX-R|Jet Ski STX 160|Jet Ski Ultra 160|Jet Ski Ultra 310",
  },
  Suzuki: {
    "Street bike":
      "Boulevard|DR650S|DR-Z400S|DR-Z400SM|DR-Z4S|DR-Z4SM|GSX-8R|GSX-8S|GSX-R600|GSX-R750|GSX-R1000|GSX-S750|GSX-S1000|Hayabusa|SV650|V-Strom 650|V-Strom 800|V-Strom 1050",
    "Dirt bike": "DR-Z50|DR-Z125L|RM85|RM-Z250|RM-Z450",
    Scooter: "Burgman 200|Burgman 400|Burgman 650",
    ATV: "KingQuad 400|KingQuad 500|KingQuad 750|QuadSport Z50|QuadSport Z90",
  },
  Polaris: {
    ATV: "Scrambler|Sportsman 110|Sportsman 450|Sportsman 570|Sportsman 850|Sportsman XP 1000",
    "Side-by-side":
      "General 1000|General XP 1000|Ranger 570|Ranger 1000|Ranger XP 1000|Ranger XP Kinetic|RZR 200|RZR Trail|RZR XP|RZR Pro XP|RZR Turbo R|RZR Pro R|Xpedition",
    Snowmobile: "650 INDY|850 INDY|RMK|PRO RMK|RMK Khaos|Switchback|Titan|Voyageur",
  },
  "Can-Am": {
    ATV: "DS 70|DS 90|Outlander|Outlander 450|Outlander 500|Outlander 570|Outlander 700|Outlander 850|Outlander 1000R|Renegade|Renegade 650|Renegade 1000R",
    "Side-by-side": "Commander|Defender|Maverick Sport|Maverick Trail|Maverick X3|Maverick R",
    "Street bike": "Origin|Pulse|Ryker|Spyder F3|Spyder RT",
  },
  CFMOTO: {
    ATV: "CFORCE 110|CFORCE 400|CFORCE 500|CFORCE 600|CFORCE 800|CFORCE 1000",
    "Side-by-side": "UFORCE 600|UFORCE 800|UFORCE 1000|UFORCE U10 Pro|ZFORCE 800|ZFORCE 950",
    "Street bike": "300NK|300SS|450NK|450SS|450MT|650NK|700CL-X|Ibex 450|Ibex 800|800NK",
  },
  "Sea-Doo": {
    "Personal watercraft":
      "Spark|Spark Trixx|GTI|GTI SE|GTR|GTR-X|GTX|GTX Limited|RXP-X|RXT-X|FishPro Scout|FishPro Sport|FishPro Trophy|Explorer Pro|Wake|Wake Pro",
  },
  "Ski-Doo": {
    Snowmobile: "Backcountry|Expedition|Freeride|Grand Touring|MXZ|Renegade|Skandic|Summit|Tundra",
  },
  "Arctic Cat": {
    Snowmobile: "Blast|Catalyst|M|Norseman|Pantera|Riot|ZR",
    ATV: "Alterra 300|Alterra 450|Alterra 600|Alterra 700",
    "Side-by-side": "Prowler|Wildcat|Wildcat XX",
  },
  Lynx: { Snowmobile: "Brutal|Rave|Shredder|Xterrain" },
  KTM: {
    "Street bike":
      "125 Duke|200 Duke|390 Duke|690 Duke|790 Duke|890 Duke|990 Duke|1290 Super Duke R|1390 Super Duke R|390 Adventure|690 Enduro R|790 Adventure|890 Adventure|1290 Super Adventure|RC 390",
    "Dirt bike":
      "50 SX|65 SX|85 SX|125 SX|150 SX|250 SX|300 SX|250 SX-F|350 SX-F|450 SX-F|250 XC|300 XC|250 XC-W|300 XC-W|350 EXC-F|500 EXC-F|Freeride E",
  },
  Husqvarna: {
    "Street bike": "Svartpilen 401|Vitpilen 401|Svartpilen 801|Norden 901|701 Enduro|701 Supermoto",
    "Dirt bike":
      "TC 50|TC 65|TC 85|TC 125|TC 250|FC 250|FC 350|FC 450|TE 150|TE 250|TE 300|FE 350|FE 450|FE 501",
  },
  GASGAS: {
    "Dirt bike":
      "MC 50|MC 65|MC 85|MC 125|MC 250|MC 250F|MC 350F|MC 450F|EC 250|EC 300|EC 350F|EX 250|EX 300|EX 350F|TXT Racing|TXT GP",
    "Street bike": "ES 700|SM 700",
  },
  "Harley-Davidson": {
    "Street bike":
      "Breakout|Electra Glide|Fat Bob|Fat Boy|Heritage Classic|Iron 883|Low Rider|Nightster|Pan America|Road Glide|Road King|Softail|Sportster|Sportster S|Street Bob|Street Glide|Tri Glide|Ultra Limited",
  },
  Indian: {
    "Street bike":
      "Challenger|Chief|Chieftain|FTR|Pursuit|Roadmaster|Scout|Sport Chief|Springfield",
  },
  BMW: {
    "Street bike":
      "C 400 GT|F 650 GS|F 750 GS|F 800 GS|F 850 GS|F 900 GS|F 900 R|F 900 XR|G 310 GS|G 310 R|K 1600|M 1000 RR|R 1200 GS|R 1250 GS|R 1250 RT|R 1300 GS|R 18|R nineT|S 1000 R|S 1000 RR|S 1000 XR",
    Scooter: "CE 02|CE 04",
  },
  Ducati: {
    "Street bike":
      "DesertX|Diavel|Hypermotard|Monster|Multistrada|Panigale V2|Panigale V4|Scrambler|Streetfighter V2|Streetfighter V4|SuperSport|XDiavel",
    "Dirt bike": "Desmo450 MX",
  },
  Triumph: {
    "Street bike":
      "Bonneville Bobber|Bonneville Speedmaster|Bonneville T100|Bonneville T120|Daytona 660|Rocket 3|Scrambler 400 X|Scrambler 900|Scrambler 1200|Speed 400|Speed Triple 1200|Street Triple 765|Tiger 660|Tiger 850 Sport|Tiger 900|Tiger 1200|Trident 660|Thruxton",
    "Dirt bike": "TF 250-X|TF 450-RC",
  },
  Aprilia: {
    "Street bike": "RS 457|RS 660|RSV4|Tuareg 660|Tuono 457|Tuono 660|Tuono V4",
    Scooter: "SR 50|SR GT",
  },
  "Moto Guzzi": { "Street bike": "Stelvio|V7|V9|V85 TT|V100 Mandello" },
  "Royal Enfield": {
    "Street bike":
      "Bear 650|Bullet 350|Classic 350|Continental GT 650|Guerrilla 450|Himalayan|Hunter 350|Interceptor 650|Meteor 350|Shotgun 650|Super Meteor 650",
  },
  Vespa: { Scooter: "GTS|GTV|Primavera|Sprint|Elettrica" },
  Piaggio: { Scooter: "Beverly|Liberty|MP3|Typhoon|Zip" },
  KYMCO: {
    Scooter: "Agility|AK 550|Like|People|Super 8|X-Town",
    ATV: "MXU|Mongoose",
    "Side-by-side": "UXV",
  },
  Segway: {
    ATV: "Snarler AT6|Snarler AT10",
    "Side-by-side": "Fugleman UT10|Super Villain|Villain SX10",
  },
  Kayo: {
    ATV: "Bull 125|Bull 200|Jackal 200|Predator 125|Storm 150",
    "Dirt bike": "K2|K4|K6|KT 250|T2|T4|TT 125|TS 90",
  },
  Beta: { "Dirt bike": "125 RR|200 RR|250 RR|300 RR|350 RR|390 RR|430 RR|480 RR|Xtrainer|Evo" },
  Sherco: { "Dirt bike": "125 SE|250 SE|300 SE|250 SEF|300 SEF|450 SEF|500 SEF|ST" },
  "Sur-Ron": { "Dirt bike": "Light Bee X|Storm Bee|Ultra Bee" },
  Talaria: { "Dirt bike": "Sting|Sting R|XXX" },
  ZERO: { "Street bike": "DS|DSR|DSR/X|FX|FXE|S|SR|SR/F|SR/S" },
  LiveWire: { "Street bike": "LiveWire ONE|S2 Del Mar|S2 Mulholland|S2 Alpinista" },
  Benelli: { "Street bike": "Leoncino 500|TRK 502|TRK 702|TNT 135" },
  "MV Agusta": { "Street bike": "Brutale|Dragster|F3|F4|Superveloce|Turismo Veloce" },
  Hisun: { ATV: "Forge|Tactic", "Side-by-side": "Sector|Strike|Vector" },
  "Tracker Off Road": { ATV: "450|600|700", "Side-by-side": "500S|800SX|EV" },
  Karavan: { "Motorcycle trailer": "KHD|KML|KUS" },
};

const makeKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const makeAliases: Record<string, string> = {
  brpcanam: "Can-Am",
  canambrp: "Can-Am",
  brpseadoo: "Sea-Doo",
  brpskidoo: "Ski-Doo",
  indianmotorcycle: "Indian",
  indianmotorcycles: "Indian",
  hondamotorcycles: "Honda",
  hondapowersports: "Honda",
  yamahamotor: "Yamaha",
  surron: "Sur-Ron",
};

export function powersportsMake(value: string) {
  const clean = value.trim().replace(/[®™]/g, "");
  const key = makeKey(clean);
  if (Object.hasOwn(makeAliases, key)) return makeAliases[key];
  return Object.keys(catalog).find((make) => makeKey(make) === key) ?? clean;
}

export function powersportsTypesForCategory(category?: string): readonly PowersportsType[] {
  if (category === "motorcycles") return motorcycleTypes;
  if (category === "powersports")
    return powersportsTypeOptions.filter((type) => categoryForPowersportsType(type) === category);
  return powersportsTypeOptions.filter((type) => type !== "Motorcycle trailer");
}

export function powersportsMakes(types: readonly PowersportsType[]) {
  return Object.entries(catalog)
    .filter(([, families]) => types.some((type) => Boolean(families[type])))
    .map(([make]) => make)
    .sort((a, b) => a.localeCompare(b));
}

export function powersportsModels(makes: readonly string[], types: readonly PowersportsType[]) {
  return [
    ...new Set(
      makes.flatMap((make) =>
        types.flatMap((type) => catalog[powersportsMake(make)]?.[type]?.split("|") ?? []),
      ),
    ),
  ].sort((a, b) => a.localeCompare(b));
}

export function powersportsModelAndTrim(
  make: string,
  type: PowersportsType,
  model: string,
  trim: string,
) {
  const exact = model.trim();
  const families = powersportsModels([make], [type]).sort((a, b) => b.length - a.length);
  const family = families.find(
    (candidate) =>
      exact.toLowerCase() === candidate.toLowerCase() ||
      exact.toLowerCase().startsWith(candidate.toLowerCase() + " "),
  );
  return {
    model: family ?? exact,
    trim:
      trim.trim() ||
      (family
        ? exact
            .slice(family.length)
            .trim()
            .replace(/^\(([^()]+)\)$/, "$1")
        : ""),
  };
}

export type PowersportsCatalogOption = {
  make: string;
  model: string;
  year: number;
  trim: string | null;
  bodyStyle: string | null;
};

export function powersportsCatalogOptions(
  listings: readonly {
    vehicle: {
      make: string | null;
      model: string | null;
      year: number | null;
      trim: string | null;
      bodyStyle: string | null;
    } | null;
    itemDetails?: Record<string, string>;
  }[],
) {
  const options = new Map<string, PowersportsCatalogOption>();
  for (const { vehicle, itemDetails } of listings) {
    if (!vehicle?.make || !vehicle.model || vehicle.year == null) continue;
    const option = {
      make: vehicle.make,
      model: vehicle.model,
      year: vehicle.year,
      trim: vehicle.trim,
      bodyStyle: itemDetails?.itemType || vehicle.bodyStyle,
    };
    options.set(JSON.stringify(option), option);
  }
  return [...options.values()];
}

export type PowersportsFilters = {
  powersportsType?: string | undefined;
  powersportsSubtype?: string | undefined;
  engineCcMin?: number | undefined;
  engineCcMax?: number | undefined;
  engineHoursMax?: number | undefined;
  seatsMin?: number | undefined;
};

export function matchesPowersportsDetails(
  details: Record<string, string>,
  filters: PowersportsFilters,
) {
  const same = (actual: string | undefined, expected: string | undefined) =>
    !expected || actual?.trim().toLowerCase() === expected.trim().toLowerCase();
  return (
    same(details.itemType, filters.powersportsType) &&
    same(details.powersportsSubtype, filters.powersportsSubtype) &&
    [
      [details.engineCc, filters.engineCcMin, "min"],
      [details.engineCc, filters.engineCcMax, "max"],
      [details.engineHours, filters.engineHoursMax, "max"],
      [details.seats, filters.seatsMin, "min"],
    ].every(
      ([actual, limit, direction]) =>
        limit == null ||
        (actual != null &&
          actual !== "" &&
          Number.isFinite(Number(actual)) &&
          (direction === "min"
            ? Number(actual) >= Number(limit)
            : Number(actual) <= Number(limit))),
    )
  );
}
