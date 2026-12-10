"use strict";
/* Padhai Desk built-in tutor knowledge base.
   This file turns compact study data into answerable questions. It is deliberately
   plain JavaScript so the tutor works from a static host with no API key. */
(function () {
  const KB = [];
  const seen = new Set();
  const keyOf = q => String(q == null ? "" : q).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const clean = s => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const withThe = c => /^(United |Netherlands$|Philippines$|Maldives$|Bahamas$|Gambia$|Democratic Republic)/.test(c) ? "the " + c : c;
  const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  const full = (s) => /\.$/.test(s) ? s : s + ".";
  function add(q, a, tags) {
    q = clean(q); a = clean(a);
    if (!q || !a) return;
    const key = keyOf(q);
    if (!key || seen.has(key)) return;
    seen.add(key);
    KB.push({ q, a, t: clean(tags || "") });
  }

  /* ---------- 1. The quiz bank already in the app ---------- */
  function addQuizFacts() {
    const F = window.QBANK && window.QBANK.FACTS;
    if (!F) return;
    for (const subject in F) {
      for (const f of F[subject]) {
        if (!Array.isArray(f) || !f[0] || !f[1]) continue;
        const main = clean(f[1]), why = clean(f[5]);
        const answer = why
          ? (why.toLowerCase().startsWith(main.toLowerCase()) ? why : main + ". " + why)
          : main + (main.endsWith(".") ? "" : ".");
        add(f[0], answer, subject + " quiz fact");
      }
    }
  }
  addQuizFacts();

  /* ---------- 2. Countries: capital, currency, continent ---------- */
  const countries = [
    ["India", "New Delhi", "Asia", "Indian rupee"],
    ["China", "Beijing", "Asia", "renminbi (yuan)"],
    ["Japan", "Tokyo", "Asia", "yen"],
    ["South Korea", "Seoul", "Asia", "won"],
    ["Pakistan", "Islamabad", "Asia", "Pakistani rupee"],
    ["Bangladesh", "Dhaka", "Asia", "taka"],
    ["Nepal", "Kathmandu", "Asia", "Nepalese rupee"],
    ["Bhutan", "Thimphu", "Asia", "ngultrum"],
    ["Maldives", "Malé", "Asia", "rufiyaa"],
    ["Afghanistan", "Kabul", "Asia", "afghani"],
    ["Iran", "Tehran", "Asia", "Iranian rial"],
    ["Iraq", "Baghdad", "Asia", "Iraqi dinar"],
    ["Saudi Arabia", "Riyadh", "Asia", "Saudi riyal"],
    ["United Arab Emirates", "Abu Dhabi", "Asia", "dirham"],
    ["Qatar", "Doha", "Asia", "Qatari riyal"],
    ["Kuwait", "Kuwait City", "Asia", "Kuwaiti dinar"],
    ["Oman", "Muscat", "Asia", "Omani rial"],
    ["Thailand", "Bangkok", "Asia", "baht"],
    ["Vietnam", "Hanoi", "Asia", "dong"],
    ["Malaysia", "Kuala Lumpur", "Asia", "ringgit"],
    ["Singapore", "Singapore", "Asia", "Singapore dollar"],
    ["Philippines", "Manila", "Asia", "Philippine peso"],
    ["Myanmar", "Naypyidaw", "Asia", "kyat"],
    ["Mongolia", "Ulaanbaatar", "Asia", "tugrik"],
    ["Kazakhstan", "Astana", "Asia", "tenge"],
    ["Sri Lanka", "Sri Jayawardenepura Kotte", "Asia", "Sri Lankan rupee"],
    ["Russia", "Moscow", "Europe and Asia", "ruble"],
    ["United Kingdom", "London", "Europe", "pound sterling"],
    ["France", "Paris", "Europe", "euro"],
    ["Germany", "Berlin", "Europe", "euro"],
    ["Italy", "Rome", "Europe", "euro"],
    ["Spain", "Madrid", "Europe", "euro"],
    ["Portugal", "Lisbon", "Europe", "euro"],
    ["Netherlands", "Amsterdam", "Europe", "euro"],
    ["Belgium", "Brussels", "Europe", "euro"],
    ["Switzerland", "Bern", "Europe", "Swiss franc"],
    ["Sweden", "Stockholm", "Europe", "Swedish krona"],
    ["Norway", "Oslo", "Europe", "Norwegian krone"],
    ["Denmark", "Copenhagen", "Europe", "Danish krone"],
    ["Poland", "Warsaw", "Europe", "zloty"],
    ["Greece", "Athens", "Europe", "euro"],
    ["Turkey", "Ankara", "Europe and Asia", "Turkish lira"],
    ["Egypt", "Cairo", "Africa", "Egyptian pound"],
    ["Nigeria", "Abuja", "Africa", "naira"],
    ["Kenya", "Nairobi", "Africa", "Kenyan shilling"],
    ["Ethiopia", "Addis Ababa", "Africa", "birr"],
    ["Ghana", "Accra", "Africa", "cedi"],
    ["Morocco", "Rabat", "Africa", "Moroccan dirham"],
    ["Algeria", "Algiers", "Africa", "Algerian dinar"],
    ["United States", "Washington, D.C.", "North America", "US dollar"],
    ["Canada", "Ottawa", "North America", "Canadian dollar"],
    ["Mexico", "Mexico City", "North America", "Mexican peso"],
    ["Brazil", "Brasília", "South America", "real"],
    ["Argentina", "Buenos Aires", "South America", "Argentine peso"],
    ["Chile", "Santiago", "South America", "Chilean peso"],
    ["Peru", "Lima", "South America", "sol"],
    ["Colombia", "Bogotá", "South America", "Colombian peso"],
    ["Australia", "Canberra", "Oceania", "Australian dollar"],
    ["New Zealand", "Wellington", "Oceania", "New Zealand dollar"],
    ["Ireland", "Dublin", "Europe", "euro"],
    ["Austria", "Vienna", "Europe", "euro"],
    ["Czechia", "Prague", "Europe", "Czech koruna"],
    ["Hungary", "Budapest", "Europe", "forint"],
    ["Romania", "Bucharest", "Europe", "leu"],
    ["Bulgaria", "Sofia", "Europe", "lev"],
    ["Finland", "Helsinki", "Europe", "euro"],
    ["Iceland", "Reykjavík", "Europe", "Icelandic króna"],
    ["Ukraine", "Kyiv", "Europe", "hryvnia"],
    ["Croatia", "Zagreb", "Europe", "euro"],
    ["Serbia", "Belgrade", "Europe", "Serbian dinar"],
    ["Slovakia", "Bratislava", "Europe", "euro"],
    ["Slovenia", "Ljubljana", "Europe", "euro"],
    ["Jordan", "Amman", "Asia", "Jordanian dinar"],
    ["Lebanon", "Beirut", "Asia", "Lebanese pound"],
    ["Uzbekistan", "Tashkent", "Asia", "sum"],
    ["Kyrgyzstan", "Bishkek", "Asia", "som"],
    ["Tajikistan", "Dushanbe", "Asia", "somoni"],
    ["Turkmenistan", "Ashgabat", "Asia", "manat"],
    ["Azerbaijan", "Baku", "Europe and Asia", "manat"],
    ["Georgia", "Tbilisi", "Europe and Asia", "lari"],
    ["Armenia", "Yerevan", "Asia", "dram"],
    ["Cambodia", "Phnom Penh", "Asia", "riel"],
    ["Laos", "Vientiane", "Asia", "kip"],
    ["Brunei", "Bandar Seri Begawan", "Asia", "Brunei dollar"],
    ["Indonesia", "Jakarta", "Asia", "rupiah"],
    ["Timor-Leste", "Dili", "Asia", "US dollar"],
    ["Cuba", "Havana", "North America", "Cuban peso"],
    ["Jamaica", "Kingston", "North America", "Jamaican dollar"],
    ["Panama", "Panama City", "North America", "balboa"],
    ["Costa Rica", "San José", "North America", "colón"],
    ["Guatemala", "Guatemala City", "North America", "quetzal"],
    ["Venezuela", "Caracas", "South America", "bolívar"],
    ["Ecuador", "Quito", "South America", "US dollar"],
    ["Bolivia", "Sucre", "South America", "boliviano"],
    ["Uruguay", "Montevideo", "South America", "Uruguayan peso"],
    ["Paraguay", "Asunción", "South America", "guaraní"],
    ["Tunisia", "Tunis", "Africa", "Tunisian dinar"],
    ["Libya", "Tripoli", "Africa", "Libyan dinar"],
    ["Sudan", "Khartoum", "Africa", "Sudanese pound"],
    ["Tanzania", "Dodoma", "Africa", "Tanzanian shilling"],
    ["Uganda", "Kampala", "Africa", "Ugandan shilling"],
    ["Zambia", "Lusaka", "Africa", "Zambian kwacha"],
    ["Mozambique", "Maputo", "Africa", "metical"],
    ["Angola", "Luanda", "Africa", "kwanza"],
    ["Senegal", "Dakar", "Africa", "CFA franc"],
    ["Mali", "Bamako", "Africa", "CFA franc"],
    ["Cameroon", "Yaoundé", "Africa", "CFA franc"],
    ["Democratic Republic of the Congo", "Kinshasa", "Africa", "Congolese franc"],
    ["Madagascar", "Antananarivo", "Africa", "ariary"],
    ["Mauritius", "Port Louis", "Africa", "Mauritian rupee"],
    ["Fiji", "Suva", "Oceania", "Fijian dollar"],
    ["Papua New Guinea", "Port Moresby", "Oceania", "kina"],
    ["Samoa", "Apia", "Oceania", "tala"],
    ["Yemen", "Sana'a", "Asia", "Yemeni rial"],
    ["Syria", "Damascus", "Asia", "Syrian pound"],
    ["Bahrain", "Manama", "Asia", "Bahraini dinar"],
    ["Cyprus", "Nicosia", "Europe and Asia", "euro"],
    ["North Korea", "Pyongyang", "Asia", "North Korean won"],
    ["Estonia", "Tallinn", "Europe", "euro"],
    ["Latvia", "Riga", "Europe", "euro"],
    ["Lithuania", "Vilnius", "Europe", "euro"],
    ["Belarus", "Minsk", "Europe", "Belarusian ruble"],
    ["Moldova", "Chișinău", "Europe", "Moldovan leu"],
    ["Albania", "Tirana", "Europe", "lek"],
    ["North Macedonia", "Skopje", "Europe", "denar"],
    ["Bosnia and Herzegovina", "Sarajevo", "Europe", "convertible mark"],
    ["Montenegro", "Podgorica", "Europe", "euro"],
    ["Luxembourg", "Luxembourg City", "Europe", "euro"],
    ["Malta", "Valletta", "Europe", "euro"],
    ["Monaco", "Monaco", "Europe", "euro"],
    ["Vatican City", "Vatican City", "Europe", "euro"],
    ["San Marino", "San Marino", "Europe", "euro"],
    ["Andorra", "Andorra la Vella", "Europe", "euro"],
    ["Liechtenstein", "Vaduz", "Europe", "Swiss franc"],
    ["South Africa", "Pretoria", "Africa", "South African rand"],
    ["Botswana", "Gaborone", "Africa", "Botswana pula"],
    ["Namibia", "Windhoek", "Africa", "Namibian dollar"],
    ["Rwanda", "Kigali", "Africa", "Rwandan franc"],
    ["Burundi", "Gitega", "Africa", "Burundian franc"],
    ["Somalia", "Mogadishu", "Africa", "Somali shilling"],
    ["Eritrea", "Asmara", "Africa", "Eritrean nakfa"],
    ["Djibouti", "Djibouti", "Africa", "Djiboutian franc"],
    ["Chad", "N'Djamena", "Africa", "CFA franc"],
    ["Niger", "Niamey", "Africa", "CFA franc"],
    ["Burkina Faso", "Ouagadougou", "Africa", "CFA franc"],
    ["Benin", "Porto-Novo", "Africa", "CFA franc"],
    ["Togo", "Lomé", "Africa", "CFA franc"],
    ["Ivory Coast", "Yamoussoukro", "Africa", "CFA franc"],
    ["Sierra Leone", "Freetown", "Africa", "Sierra Leonean leone"],
    ["Liberia", "Monrovia", "Africa", "Liberian dollar"],
    ["Guinea", "Conakry", "Africa", "Guinean franc"],
    ["Guinea-Bissau", "Bissau", "Africa", "CFA franc"],
    ["Gambia", "Banjul", "Africa", "dalasi"],
    ["Mauritania", "Nouakchott", "Africa", "ouguiya"],
    ["Gabon", "Libreville", "Africa", "CFA franc"],
    ["Republic of the Congo", "Brazzaville", "Africa", "CFA franc"],
    ["Central African Republic", "Bangui", "Africa", "CFA franc"],
    ["South Sudan", "Juba", "Africa", "South Sudanese pound"],
    ["Malawi", "Lilongwe", "Africa", "Malawian kwacha"],
    ["Lesotho", "Maseru", "Africa", "loti"],
    ["Eswatini", "Mbabane", "Africa", "lilangeni"],
    ["Seychelles", "Victoria", "Africa", "Seychellois rupee"],
    ["Cape Verde", "Praia", "Africa", "Cape Verdean escudo"],
    ["Sao Tome and Principe", "São Tomé", "Africa", "dobra"],
    ["Comoros", "Moroni", "Africa", "Comorian franc"],
    ["Honduras", "Tegucigalpa", "North America", "lempira"],
    ["Nicaragua", "Managua", "North America", "córdoba"],
    ["El Salvador", "San Salvador", "North America", "US dollar"],
    ["Belize", "Belmopan", "North America", "Belize dollar"],
    ["Haiti", "Port-au-Prince", "North America", "gourde"],
    ["Dominican Republic", "Santo Domingo", "North America", "Dominican peso"],
    ["Bahamas", "Nassau", "North America", "Bahamian dollar"],
    ["Trinidad and Tobago", "Port of Spain", "North America", "Trinidad and Tobago dollar"],
    ["Barbados", "Bridgetown", "North America", "Barbadian dollar"],
    ["Saint Lucia", "Castries", "North America", "Eastern Caribbean dollar"],
    ["Grenada", "St. George's", "North America", "Eastern Caribbean dollar"],
    ["Antigua and Barbuda", "Saint John's", "North America", "Eastern Caribbean dollar"],
    ["Saint Kitts and Nevis", "Basseterre", "North America", "Eastern Caribbean dollar"],
    ["Saint Vincent and the Grenadines", "Kingstown", "North America", "Eastern Caribbean dollar"],
    ["Dominica", "Roseau", "North America", "Eastern Caribbean dollar"],
    ["Guyana", "Georgetown", "South America", "Guyanese dollar"],
    ["Suriname", "Paramaribo", "South America", "Surinamese dollar"],
    ["Tonga", "Nuku'alofa", "Oceania", "pa'anga"],
    ["Vanuatu", "Port Vila", "Oceania", "vatu"],
    ["Solomon Islands", "Honiara", "Oceania", "Solomon Islands dollar"],
    ["Kiribati", "South Tarawa", "Oceania", "Australian dollar"],
    ["Micronesia", "Palikir", "Oceania", "US dollar"],
    ["Marshall Islands", "Majuro", "Oceania", "US dollar"],
    ["Palau", "Ngerulmud", "Oceania", "US dollar"],
    ["Nauru", "Yaren", "Oceania", "Australian dollar"],
    ["Tuvalu", "Funafuti", "Oceania", "Australian dollar"]
  ];
  for (const [c, city, cont, cur] of countries) {
    add("What is the capital of " + withThe(c) + "?", "The capital of " + withThe(c) + " is " + full(city), "capital country " + c + " " + cont);
    add(city + " is the capital of which country?", city + " is the capital of " + withThe(c) + ".", "capital country " + c);
    add("What is the currency of " + withThe(c) + "?", cap(withThe(c)) + " uses the " + cur + ".", "currency country money " + c);
    add("On which continent is " + withThe(c) + "?", cap(withThe(c)) + " is in " + cont + ".", "continent geography country " + c);
    /* Same facts asked in other common ways. */
    add("What is the capital city of " + withThe(c) + "?", "The capital city of " + withThe(c) + " is " + full(city), "capital country " + c);
    add("Which country has its capital at " + city + "?", city + " is the capital of " + withThe(c) + ".", "capital country " + c);
    add("Which currency is used in " + withThe(c) + "?", cap(withThe(c)) + " uses the " + cur + ".", "currency country money " + c);
    add("In which continent is " + withThe(c) + " located?", cap(withThe(c)) + " is in " + cont + ".", "continent geography country " + c);
  }
  /* Common short names people type instead of the full country name. */
  const countryAliases = [
    ["USA", "United States", "Washington, D.C.", "North America", "US dollar"],
    ["America", "United States", "Washington, D.C.", "North America", "US dollar"],
    ["UK", "United Kingdom", "London", "Europe", "pound sterling"],
    ["Britain", "United Kingdom", "London", "Europe", "pound sterling"],
    ["Great Britain", "United Kingdom", "London", "Europe", "pound sterling"],
    ["England", "England", "London", "Europe", "pound sterling"],
    ["Scotland", "Scotland", "Edinburgh", "Europe", "pound sterling"],
    ["Wales", "Wales", "Cardiff", "Europe", "pound sterling"],
    ["Northern Ireland", "Northern Ireland", "Belfast", "Europe", "pound sterling"],
    ["UAE", "United Arab Emirates", "Abu Dhabi", "Asia", "dirham"]
  ];
  for (const [alias, name, city, cont, cur] of countryAliases) {
    add("What is the capital of " + alias + "?", "The capital of " + withThe(name) + " is " + full(city), "capital country " + alias + " " + name + " " + cont);
    add("What is the currency of " + alias + "?", cap(withThe(name)) + " uses the " + cur + ".", "currency country money " + alias + " " + name);
    add("On which continent is " + alias + "?", cap(withThe(name)) + " is in " + cont + ".", "continent geography country " + alias + " " + name);
  }

  /* ---------- 3. Indian states and union territories ---------- */
  const indiaPlaces = [
    ["Andhra Pradesh", "Amaravati", "state"],
    ["Arunachal Pradesh", "Itanagar", "state"],
    ["Assam", "Dispur", "state"],
    ["Bihar", "Patna", "state"],
    ["Chhattisgarh", "Raipur", "state"],
    ["Goa", "Panaji", "state"],
    ["Gujarat", "Gandhinagar", "state"],
    ["Haryana", "Chandigarh", "state"],
    ["Himachal Pradesh", "Shimla", "state"],
    ["Jharkhand", "Ranchi", "state"],
    ["Karnataka", "Bengaluru", "state"],
    ["Kerala", "Thiruvananthapuram", "state"],
    ["Madhya Pradesh", "Bhopal", "state"],
    ["Maharashtra", "Mumbai", "state"],
    ["Manipur", "Imphal", "state"],
    ["Meghalaya", "Shillong", "state"],
    ["Mizoram", "Aizawl", "state"],
    ["Nagaland", "Kohima", "state"],
    ["Odisha", "Bhubaneswar", "state"],
    ["Punjab", "Chandigarh", "state"],
    ["Rajasthan", "Jaipur", "state"],
    ["Sikkim", "Gangtok", "state"],
    ["Tamil Nadu", "Chennai", "state"],
    ["Telangana", "Hyderabad", "state"],
    ["Tripura", "Agartala", "state"],
    ["Uttar Pradesh", "Lucknow", "state"],
    ["Uttarakhand", "Dehradun", "state"],
    ["West Bengal", "Kolkata", "state"],
    ["Andaman and Nicobar Islands", "Port Blair", "union territory"],
    ["Chandigarh", "Chandigarh", "union territory"],
    ["Dadra and Nagar Haveli and Daman and Diu", "Daman", "union territory"],
    ["Delhi", "New Delhi", "union territory"],
    ["Jammu and Kashmir", "Srinagar in summer and Jammu in winter", "union territory"],
    ["Ladakh", "Leh", "union territory"],
    ["Lakshadweep", "Kavaratti", "union territory"],
    ["Puducherry", "Puducherry", "union territory"]
  ];
  const sharedCapitals = new Set(["Chandigarh"]);
  for (const [place, cap, kind] of indiaPlaces) {
    add("What is the capital of " + place + "?", "The capital of " + place + " is " + cap + ".", "capital india " + kind + " " + place);
    if (!sharedCapitals.has(cap)) {
      add(cap + " is the capital of which Indian " + kind + "?", cap + " is the capital of " + place + ".", "capital india " + kind + " " + place);
    }
  }
  add("How many states are there in India?", "India has 28 states and 8 union territories.", "india states civics");
  add("How many union territories are there in India?", "India has 8 union territories.", "india union territories civics");
  add("What is the capital of India?", "The capital of India is New Delhi.", "capital india civics");

  /* ---------- 4. Chemical elements ---------- */
  const elements = [
    ["Hydrogen", "H", 1], ["Helium", "He", 2], ["Lithium", "Li", 3], ["Beryllium", "Be", 4],
    ["Boron", "B", 5], ["Carbon", "C", 6], ["Nitrogen", "N", 7], ["Oxygen", "O", 8],
    ["Fluorine", "F", 9], ["Neon", "Ne", 10], ["Sodium", "Na", 11], ["Magnesium", "Mg", 12],
    ["Aluminium", "Al", 13], ["Silicon", "Si", 14], ["Phosphorus", "P", 15], ["Sulfur", "S", 16],
    ["Chlorine", "Cl", 17], ["Argon", "Ar", 18], ["Potassium", "K", 19], ["Calcium", "Ca", 20],
    ["Scandium", "Sc", 21], ["Titanium", "Ti", 22], ["Vanadium", "V", 23], ["Chromium", "Cr", 24],
    ["Manganese", "Mn", 25], ["Iron", "Fe", 26], ["Cobalt", "Co", 27], ["Nickel", "Ni", 28],
    ["Copper", "Cu", 29], ["Zinc", "Zn", 30], ["Gallium", "Ga", 31], ["Germanium", "Ge", 32],
    ["Arsenic", "As", 33], ["Selenium", "Se", 34], ["Bromine", "Br", 35], ["Krypton", "Kr", 36],
    ["Rubidium", "Rb", 37], ["Strontium", "Sr", 38], ["Yttrium", "Y", 39], ["Zirconium", "Zr", 40],
    ["Niobium", "Nb", 41], ["Molybdenum", "Mo", 42], ["Technetium", "Tc", 43], ["Ruthenium", "Ru", 44],
    ["Rhodium", "Rh", 45], ["Palladium", "Pd", 46], ["Silver", "Ag", 47], ["Cadmium", "Cd", 48],
    ["Indium", "In", 49], ["Tin", "Sn", 50], ["Antimony", "Sb", 51], ["Tellurium", "Te", 52],
    ["Iodine", "I", 53], ["Xenon", "Xe", 54], ["Caesium", "Cs", 55], ["Barium", "Ba", 56],
    ["Lanthanum", "La", 57], ["Cerium", "Ce", 58], ["Praseodymium", "Pr", 59], ["Neodymium", "Nd", 60],
    ["Promethium", "Pm", 61], ["Samarium", "Sm", 62], ["Europium", "Eu", 63], ["Gadolinium", "Gd", 64],
    ["Terbium", "Tb", 65], ["Dysprosium", "Dy", 66], ["Holmium", "Ho", 67], ["Erbium", "Er", 68],
    ["Thulium", "Tm", 69], ["Ytterbium", "Yb", 70], ["Lutetium", "Lu", 71], ["Hafnium", "Hf", 72],
    ["Tantalum", "Ta", 73], ["Tungsten", "W", 74], ["Rhenium", "Re", 75], ["Osmium", "Os", 76],
    ["Iridium", "Ir", 77], ["Platinum", "Pt", 78], ["Gold", "Au", 79], ["Mercury", "Hg", 80],
    ["Thallium", "Tl", 81], ["Lead", "Pb", 82], ["Bismuth", "Bi", 83], ["Polonium", "Po", 84],
    ["Astatine", "At", 85], ["Radon", "Rn", 86], ["Francium", "Fr", 87], ["Radium", "Ra", 88],
    ["Actinium", "Ac", 89], ["Thorium", "Th", 90], ["Protactinium", "Pa", 91], ["Uranium", "U", 92],
    ["Neptunium", "Np", 93], ["Plutonium", "Pu", 94], ["Americium", "Am", 95], ["Curium", "Cm", 96],
    ["Berkelium", "Bk", 97], ["Californium", "Cf", 98], ["Einsteinium", "Es", 99], ["Fermium", "Fm", 100],
    ["Mendelevium", "Md", 101], ["Nobelium", "No", 102], ["Lawrencium", "Lr", 103], ["Rutherfordium", "Rf", 104],
    ["Dubnium", "Db", 105], ["Seaborgium", "Sg", 106], ["Bohrium", "Bh", 107], ["Hassium", "Hs", 108],
    ["Meitnerium", "Mt", 109], ["Darmstadtium", "Ds", 110], ["Roentgenium", "Rg", 111], ["Copernicium", "Cn", 112],
    ["Nihonium", "Nh", 113], ["Flerovium", "Fl", 114], ["Moscovium", "Mc", 115], ["Livermorium", "Lv", 116],
    ["Tennessine", "Ts", 117], ["Oganesson", "Og", 118]
  ];
  for (const [name, sym, num] of elements) {
    add("What is the chemical symbol of " + name + "?", "The chemical symbol of " + name + " is " + sym + ".", "chemistry element symbol " + name);
    add("What is the atomic number of " + name + "?", "The atomic number of " + name + " is " + num + ".", "chemistry element atomic number " + name);
    add("Which element has atomic number " + num + "?", "The element with atomic number " + num + " is " + name + " (" + sym + ").", "chemistry element atomic number " + name);
    add("Which element has the chemical symbol " + sym + "?", "The symbol " + sym + " stands for " + name + ".", "chemistry element symbol " + name);
  }

  /* ---------- 5. English vocabulary ---------- */
  const synonyms = [
    ["happy", "joyful"], ["sad", "unhappy"], ["big", "large"], ["small", "tiny"],
    ["fast", "quick"], ["slow", "sluggish"], ["beautiful", "pretty"], ["ugly", "unsightly"],
    ["smart", "intelligent"], ["brave", "courageous"], ["afraid", "scared"], ["angry", "furious"],
    ["calm", "peaceful"], ["difficult", "hard"], ["easy", "simple"], ["rich", "wealthy"],
    ["poor", "needy"], ["begin", "start"], ["end", "finish"], ["buy", "purchase"],
    ["help", "assist"], ["tell", "inform"], ["ask", "inquire"], ["answer", "reply"],
    ["speak", "talk"], ["shout", "yell"], ["work", "labour"], ["rest", "relax"],
    ["gift", "present"], ["friend", "companion"], ["enemy", "foe"], ["house", "dwelling"],
    ["car", "automobile"], ["journey", "trip"], ["food", "nourishment"], ["teacher", "instructor"],
    ["student", "pupil"], ["doctor", "physician"], ["leader", "chief"], ["war", "conflict"],
    ["peace", "harmony"], ["danger", "peril"], ["safe", "secure"], ["strong", "powerful"],
    ["weak", "frail"], ["clean", "spotless"], ["dirty", "filthy"], ["bright", "radiant"],
    ["dark", "gloomy"], ["hot", "scorching"], ["cold", "chilly"], ["wet", "damp"],
    ["dry", "arid"], ["old", "ancient"], ["new", "fresh"], ["true", "accurate"],
    ["false", "untrue"], ["important", "significant"], ["famous", "renowned"], ["strange", "odd"],
    ["ordinary", "common"], ["kind", "benevolent"], ["cruel", "brutal"], ["funny", "amusing"],
    ["serious", "solemn"], ["quiet", "silent"], ["noisy", "loud"], ["quick", "rapid"],
    ["abundant", "plentiful"], ["accurate", "correct"], ["active", "energetic"], ["ancient", "old"],
    ["arrive", "reach"], ["awful", "terrible"], ["begin", "commence"], ["brave", "valiant"],
    ["calm", "tranquil"], ["careful", "cautious"], ["cheap", "inexpensive"], ["choose", "select"],
    ["close", "shut"], ["combine", "join"], ["complete", "finish"], ["cry", "weep"],
    ["dangerous", "risky"], ["decide", "determine"], ["delicious", "tasty"], ["empty", "vacant"],
    ["enormous", "huge"], ["famous", "well known"], ["fat", "obese"], ["foolish", "silly"],
    ["fortunate", "lucky"], ["generous", "kind"], ["gigantic", "massive"], ["glad", "pleased"],
    ["hard", "tough"], ["honest", "truthful"], ["intelligent", "smart"], ["interesting", "fascinating"],
    ["laugh", "chuckle"], ["love", "adore"], ["mistake", "error"], ["near", "close"],
    ["necessary", "essential"], ["polite", "courteous"], ["poor", "impoverished"], ["quiet", "hushed"],
    ["rich", "affluent"], ["rude", "impolite"], ["sad", "sorrowful"], ["scared", "frightened"],
    ["show", "display"], ["small", "little"], ["start", "begin"], ["stop", "halt"],
    ["strong", "sturdy"], ["tired", "weary"], ["true", "genuine"], ["usual", "normal"],
    ["wealthy", "rich"], ["wise", "sensible"], ["wonderful", "marvellous"], ["wrong", "incorrect"],
    ["yell", "shout"], ["young", "youthful"]
  ];
  for (const [word, syn] of synonyms) {
    add("What is a synonym for " + word + "?", "A synonym for " + word + " is " + syn + ".", "english vocabulary synonym " + word + " " + syn);
    add("What does " + word + " mean?", word + " means " + syn + ".", "english vocabulary meaning " + word + " " + syn);
  }

  const antonyms = [
    ["happy", "sad"], ["big", "small"], ["fast", "slow"], ["hot", "cold"],
    ["day", "night"], ["up", "down"], ["left", "right"], ["open", "closed"],
    ["begin", "end"], ["buy", "sell"], ["rich", "poor"], ["strong", "weak"],
    ["young", "old"], ["tall", "short"], ["long", "short"], ["wide", "narrow"],
    ["deep", "shallow"], ["light", "dark"], ["heavy", "light"], ["hard", "soft"],
    ["wet", "dry"], ["clean", "dirty"], ["full", "empty"], ["early", "late"],
    ["inside", "outside"], ["above", "below"], ["before", "after"], ["true", "false"],
    ["love", "hate"], ["friend", "enemy"], ["win", "lose"], ["give", "take"],
    ["push", "pull"], ["arrive", "depart"], ["remember", "forget"], ["accept", "reject"],
    ["build", "destroy"], ["praise", "blame"], ["laugh", "cry"], ["asleep", "awake"],
    ["brave", "cowardly"], ["careless", "careful"], ["dangerous", "safe"], ["expensive", "cheap"],
    ["beautiful", "ugly"], ["ancient", "modern"], ["difficult", "easy"], ["noisy", "quiet"],
    ["polite", "rude"], ["generous", "selfish"], ["honest", "dishonest"], ["humble", "proud"],
    ["optimistic", "pessimistic"], ["temporary", "permanent"], ["visible", "invisible"], ["possible", "impossible"],
    ["artificial", "natural"], ["encourage", "discourage"], ["success", "failure"], ["victory", "defeat"],
    ["bitter", "sweet"], ["black", "white"], ["bold", "timid"], ["borrow", "lend"],
    ["bottom", "top"], ["broad", "narrow"], ["calm", "agitated"], ["cheap", "expensive"],
    ["clever", "foolish"], ["close", "far"], ["correct", "wrong"], ["courage", "fear"],
    ["create", "destroy"], ["demand", "supply"], ["divide", "multiply"], ["doubt", "trust"],
    ["east", "west"], ["enjoy", "dislike"], ["enter", "exit"], ["fail", "succeed"],
    ["far", "near"], ["fat", "thin"], ["few", "many"], ["find", "lose"],
    ["first", "last"], ["float", "sink"], ["forgive", "punish"], ["freeze", "melt"],
    ["generous", "mean"], ["gentle", "rough"], ["grow", "shrink"], ["guilty", "innocent"],
    ["healthy", "sick"], ["high", "low"], ["hollow", "solid"], ["hope", "despair"],
    ["include", "exclude"], ["increase", "decrease"], ["inner", "outer"], ["joy", "sorrow"],
    ["junior", "senior"], ["kind", "cruel"], ["known", "unknown"], ["laugh", "weep"],
    ["lazy", "diligent"], ["lead", "follow"], ["lend", "borrow"], ["like", "dislike"],
    ["loud", "quiet"], ["major", "minor"], ["maximum", "minimum"], ["nervous", "calm"],
    ["north", "south"], ["obey", "disobey"], ["order", "chaos"], ["parent", "child"],
    ["poverty", "wealth"], ["powerful", "weak"], ["private", "public"], ["question", "answer"],
    ["rapid", "slow"], ["respect", "insult"], ["right", "wrong"], ["rough", "smooth"],
    ["same", "different"], ["sink", "float"], ["sour", "sweet"], ["start", "stop"],
    ["sunny", "cloudy"], ["thick", "thin"], ["war", "peace"], ["wise", "foolish"]
  ];
  for (const [x, y] of antonyms) {
    add("What is the opposite of " + x + "?", "The opposite of " + x + " is " + y + ".", "english vocabulary antonym opposite " + x + " " + y);
    add("What is the opposite of " + y + "?", "The opposite of " + y + " is " + x + ".", "english vocabulary antonym opposite " + x + " " + y);
  }

  /* ---------- 6. English idioms ---------- */
  const idioms = [
    ["a piece of cake", "something very easy"],
    ["break the ice", "start a conversation and make people feel comfortable"],
    ["hit the nail on the head", "say exactly the right thing"],
    ["once in a blue moon", "very rarely"],
    ["under the weather", "feeling unwell"],
    ["cost an arm and a leg", "be very expensive"],
    ["let the cat out of the bag", "reveal a secret by mistake"],
    ["burn the midnight oil", "study or work late at night"],
    ["on cloud nine", "very happy"],
    ["spill the beans", "reveal a secret"],
    ["in hot water", "in trouble"],
    ["the ball is in your court", "it is your turn to take action"],
    ["bite the bullet", "face a difficult situation bravely"],
    ["call it a day", "stop working for the day"],
    ["cut corners", "do something quickly and carelessly to save effort"],
    ["hit the books", "study hard"],
    ["keep an eye on", "watch carefully"],
    ["look before you leap", "think carefully before you act"],
    ["make ends meet", "manage with the money you have"],
    ["no pain, no gain", "success requires effort"],
    ["pull someone's leg", "tease someone as a joke"],
    ["rain cats and dogs", "rain very heavily"],
    ["see eye to eye", "agree with each other"],
    ["sit on the fence", "avoid choosing a side"],
    ["take it easy", "relax and not worry"],
    ["the last straw", "the final problem that makes you lose patience"],
    ["time flies", "time passes very quickly"],
    ["turn a blind eye", "pretend not to notice something wrong"],
    ["a blessing in disguise", "something that seems bad at first but turns out well"],
    ["actions speak louder than words", "what you do matters more than what you say"],
    ["better late than never", "doing something late is better than not doing it at all"],
    ["birds of a feather flock together", "people with similar interests often stay together"],
    ["do not judge a book by its cover", "do not judge someone by appearance"],
    ["easier said than done", "easy to suggest but hard to do"],
    ["every cloud has a silver lining", "there is hope even in a bad situation"],
    ["practice makes perfect", "repeating something improves your skill"],
    ["the early bird catches the worm", "people who act early get the advantage"],
    ["two heads are better than one", "working together gives better results"],
    ["a stitch in time saves nine", "fix a small problem early before it grows"],
    ["all that glitters is not gold", "not everything that looks good is really good"]
  ];
  for (const [idiom, meaning] of idioms) {
    add("What does the idiom " + idiom + " mean?", "The idiom " + idiom + " means " + meaning + ".", "english idiom phrase meaning " + idiom);
  }

  window.TUTOR_KB = window.TUTOR_KB || [];
  window.TUTOR_KB.push(...KB);
})();
