export const FIRST_NAMES = ["Ada", "Linus", "Grace", "Alan", "Margaret", "Ken", "Barbara", "Dennis", "Radia", "Tim", "Katherine", "Guido", "Anita", "James", "Sofia", "Noah", "Priya", "Diego", "Mei", "Omar", "Elena", "Jonas"];
export const LAST_NAMES = ["Lovelace", "Torvalds", "Hopper", "Turing", "Hamilton", "Thompson", "Liskov", "Ritchie", "Perlman", "Berners-Lee", "Johnson", "Rossum", "Borg", "Gosling", "Kovalev", "Schmidt", "Patel", "Silva", "Chen", "Hassan", "Novak", "Meyer"];
export const WORDS = ["alpha", "bright", "cloud", "delta", "ember", "flux", "green", "harbor", "indigo", "juniper", "kinetic", "lunar", "maple", "nova", "ocean", "pixel", "quiet", "river", "solar", "tide", "urban", "vivid", "wave", "xenon", "yellow", "zenith"];
export const COMPANIES = ["Northwind Labs", "Acme Corp", "Globex", "Initech", "Hooli", "Umbrella Group", "Stark Industries", "Wayne Enterprises", "Soylent", "Vandelay Import/Export", "Pied Piper", "Cyberdyne"];
export const JOBS = ["Software Engineer", "Product Manager", "Designer", "Data Analyst", "DevOps Engineer", "QA Engineer", "Account Executive", "Support Specialist", "Marketing Lead", "CTO", "Researcher", "Technical Writer"];
export const CITIES = ["Berlin", "Lisbon", "Austin", "Toronto", "Osaka", "Nairobi", "Dublin", "Bogotá", "Helsinki", "Melbourne", "Seoul", "Cape Town", "Warsaw", "Medellín", "Vancouver", "Prague"];
export const COUNTRIES = ["Germany", "Portugal", "United States", "Canada", "Japan", "Kenya", "Ireland", "Colombia", "Finland", "Australia", "South Korea", "South Africa", "Poland", "Czechia"];
export const STREETS = ["Main St", "Oak Ave", "Maple Rd", "Harbor Blvd", "Market St", "Pine Ln", "River Rd", "Sunset Way", "King St", "Park Ave"];
export const TAGS = ["frontend", "backend", "design", "ops", "mobile", "research", "urgent", "draft", "review", "archived"];
export const LOREM = ["lorem", "ipsum", "dolor", "sit", "amet", "consectetur", "adipiscing", "elit", "sed", "do", "eiusmod", "tempor", "incididunt", "ut", "labore", "et", "dolore", "magna", "aliqua"];

/** Deterministic PRNG (mulberry32). Same seed -> same dataset. */
export function rng(seed = Date.now()) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick(random, list) {
  return list[Math.floor(random() * list.length)];
}

export function intBetween(random, min, max) {
  return Math.floor(random() * (max - min + 1)) + min;
}

export function digits(random, count) {
  let out = "";
  for (let i = 0; i < count; i += 1) out += intBetween(random, 0, 9);
  return out;
}

export function uuid(random) {
  const hex = (count) => Array.from({ length: count }, () => "0123456789abcdef"[intBetween(random, 0, 15)]).join("");
  return `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
}
