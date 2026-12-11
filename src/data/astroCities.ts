import type { Language } from '../types/board';

export interface AstroCountry {
  code: string;
  labelTr: string;
  labelEn: string;
}

export interface AstroCity {
  id: string;
  countryCode: string;
  labelTr: string;
  labelEn: string;
  lat: number;
  lon: number;
  timeZone: string;
  /** Fallback standard UTC offset if Intl timezone lookup is unavailable */
  utcOffsetHours: number;
}

export const ASTRO_COUNTRIES: AstroCountry[] = [
  { code: 'AR', labelTr: 'Arjantin', labelEn: 'Argentina' },
  { code: 'AU', labelTr: 'Avustralya', labelEn: 'Australia' },
  { code: 'AT', labelTr: 'Avusturya', labelEn: 'Austria' },
  { code: 'AZ', labelTr: 'Azerbaycan', labelEn: 'Azerbaijan' },
  { code: 'AE', labelTr: 'Birleşik Arap Emirlikleri', labelEn: 'United Arab Emirates' },
  { code: 'BE', labelTr: 'Belçika', labelEn: 'Belgium' },
  { code: 'BR', labelTr: 'Brezilya', labelEn: 'Brazil' },
  { code: 'CA', labelTr: 'Kanada', labelEn: 'Canada' },
  { code: 'CH', labelTr: 'İsviçre', labelEn: 'Switzerland' },
  { code: 'CY', labelTr: 'Kıbrıs', labelEn: 'Cyprus' },
  { code: 'CZ', labelTr: 'Çekya', labelEn: 'Czechia' },
  { code: 'DE', labelTr: 'Almanya', labelEn: 'Germany' },
  { code: 'DK', labelTr: 'Danimarka', labelEn: 'Denmark' },
  { code: 'EG', labelTr: 'Mısır', labelEn: 'Egypt' },
  { code: 'ES', labelTr: 'İspanya', labelEn: 'Spain' },
  { code: 'FI', labelTr: 'Finlandiya', labelEn: 'Finland' },
  { code: 'FR', labelTr: 'Fransa', labelEn: 'France' },
  { code: 'GB', labelTr: 'Birleşik Krallık', labelEn: 'United Kingdom' },
  { code: 'GR', labelTr: 'Yunanistan', labelEn: 'Greece' },
  { code: 'HU', labelTr: 'Macaristan', labelEn: 'Hungary' },
  { code: 'IE', labelTr: 'İrlanda', labelEn: 'Ireland' },
  { code: 'IN', labelTr: 'Hindistan', labelEn: 'India' },
  { code: 'IT', labelTr: 'İtalya', labelEn: 'Italy' },
  { code: 'JP', labelTr: 'Japonya', labelEn: 'Japan' },
  { code: 'KR', labelTr: 'Güney Kore', labelEn: 'South Korea' },
  { code: 'MX', labelTr: 'Meksika', labelEn: 'Mexico' },
  { code: 'NL', labelTr: 'Hollanda', labelEn: 'Netherlands' },
  { code: 'NO', labelTr: 'Norveç', labelEn: 'Norway' },
  { code: 'NZ', labelTr: 'Yeni Zelanda', labelEn: 'New Zealand' },
  { code: 'PL', labelTr: 'Polonya', labelEn: 'Poland' },
  { code: 'PT', labelTr: 'Portekiz', labelEn: 'Portugal' },
  { code: 'RO', labelTr: 'Romanya', labelEn: 'Romania' },
  { code: 'RU', labelTr: 'Rusya', labelEn: 'Russia' },
  { code: 'SA', labelTr: 'Suudi Arabistan', labelEn: 'Saudi Arabia' },
  { code: 'SE', labelTr: 'İsveç', labelEn: 'Sweden' },
  { code: 'SG', labelTr: 'Singapur', labelEn: 'Singapore' },
  { code: 'TR', labelTr: 'Türkiye', labelEn: 'Turkey' },
  { code: 'US', labelTr: 'Amerika Birleşik Devletleri', labelEn: 'United States' },
  { code: 'ZA', labelTr: 'Güney Afrika', labelEn: 'South Africa' },
];

/**
 * Global birth location catalog grouped by ISO countryCode, preserving all 81 Turkish
 * provinces alongside major worldwide cities with exact coordinates & IANA timeZones.
 */
export const ASTRO_CITIES: AstroCity[] = [
  // Argentina
  { id: 'buenosaires', countryCode: 'AR', labelTr: 'Buenos Aires', labelEn: 'Buenos Aires', lat: -34.6037, lon: -58.3816, timeZone: 'America/Argentina/Buenos_Aires', utcOffsetHours: -3 },
  { id: 'cordoba_ar', countryCode: 'AR', labelTr: 'Córdoba', labelEn: 'Córdoba', lat: -31.4201, lon: -64.1888, timeZone: 'America/Argentina/Cordoba', utcOffsetHours: -3 },

  // Australia
  { id: 'sydney', countryCode: 'AU', labelTr: 'Sidney', labelEn: 'Sydney', lat: -33.8688, lon: 151.2093, timeZone: 'Australia/Sydney', utcOffsetHours: 10 },
  { id: 'melbourne', countryCode: 'AU', labelTr: 'Melbourne', labelEn: 'Melbourne', lat: -37.8136, lon: 144.9631, timeZone: 'Australia/Melbourne', utcOffsetHours: 10 },
  { id: 'brisbane', countryCode: 'AU', labelTr: 'Brisbane', labelEn: 'Brisbane', lat: -27.4698, lon: 153.0251, timeZone: 'Australia/Brisbane', utcOffsetHours: 10 },
  { id: 'perth', countryCode: 'AU', labelTr: 'Perth', labelEn: 'Perth', lat: -31.9505, lon: 115.8605, timeZone: 'Australia/Perth', utcOffsetHours: 8 },
  { id: 'adelaide', countryCode: 'AU', labelTr: 'Adelaide', labelEn: 'Adelaide', lat: -34.9285, lon: 138.6007, timeZone: 'Australia/Adelaide', utcOffsetHours: 9.5 },

  // Austria
  { id: 'vienna', countryCode: 'AT', labelTr: 'Viyana', labelEn: 'Vienna', lat: 48.2082, lon: 16.3738, timeZone: 'Europe/Vienna', utcOffsetHours: 1 },
  { id: 'salzburg', countryCode: 'AT', labelTr: 'Salzburg', labelEn: 'Salzburg', lat: 47.8095, lon: 13.055, timeZone: 'Europe/Vienna', utcOffsetHours: 1 },
  { id: 'graz', countryCode: 'AT', labelTr: 'Graz', labelEn: 'Graz', lat: 47.0707, lon: 15.4395, timeZone: 'Europe/Vienna', utcOffsetHours: 1 },

  // Azerbaijan
  { id: 'baku', countryCode: 'AZ', labelTr: 'Bakü', labelEn: 'Baku', lat: 40.4093, lon: 49.8671, timeZone: 'Asia/Baku', utcOffsetHours: 4 },
  { id: 'ganja', countryCode: 'AZ', labelTr: 'Gence', labelEn: 'Ganja', lat: 40.6828, lon: 46.3606, timeZone: 'Asia/Baku', utcOffsetHours: 4 },

  // UAE
  { id: 'dubai', countryCode: 'AE', labelTr: 'Dubai', labelEn: 'Dubai', lat: 25.2048, lon: 55.2708, timeZone: 'Asia/Dubai', utcOffsetHours: 4 },
  { id: 'abudhabi', countryCode: 'AE', labelTr: 'Abu Dabi', labelEn: 'Abu Dhabi', lat: 24.4539, lon: 54.3773, timeZone: 'Asia/Dubai', utcOffsetHours: 4 },

  // Belgium
  { id: 'brussels', countryCode: 'BE', labelTr: 'Brüksel', labelEn: 'Brussels', lat: 50.8503, lon: 4.3517, timeZone: 'Europe/Brussels', utcOffsetHours: 1 },
  { id: 'antwerp', countryCode: 'BE', labelTr: 'Anvers', labelEn: 'Antwerp', lat: 51.2194, lon: 4.4025, timeZone: 'Europe/Brussels', utcOffsetHours: 1 },
  { id: 'ghent', countryCode: 'BE', labelTr: 'Gent', labelEn: 'Ghent', lat: 51.0543, lon: 3.7174, timeZone: 'Europe/Brussels', utcOffsetHours: 1 },

  // Brazil
  { id: 'saopaulo', countryCode: 'BR', labelTr: 'São Paulo', labelEn: 'São Paulo', lat: -23.5505, lon: -46.6333, timeZone: 'America/Sao_Paulo', utcOffsetHours: -3 },
  { id: 'riodejaneiro', countryCode: 'BR', labelTr: 'Rio de Janeiro', labelEn: 'Rio de Janeiro', lat: -22.9068, lon: -43.1729, timeZone: 'America/Sao_Paulo', utcOffsetHours: -3 },
  { id: 'brasilia', countryCode: 'BR', labelTr: 'Brezilya', labelEn: 'Brasília', lat: -15.7975, lon: -47.8919, timeZone: 'America/Sao_Paulo', utcOffsetHours: -3 },

  // Canada
  { id: 'toronto', countryCode: 'CA', labelTr: 'Toronto', labelEn: 'Toronto', lat: 43.6532, lon: -79.3832, timeZone: 'America/Toronto', utcOffsetHours: -5 },
  { id: 'vancouver', countryCode: 'CA', labelTr: 'Vancouver', labelEn: 'Vancouver', lat: 49.2827, lon: -123.1207, timeZone: 'America/Vancouver', utcOffsetHours: -8 },
  { id: 'montreal', countryCode: 'CA', labelTr: 'Montreal', labelEn: 'Montreal', lat: 45.5017, lon: -73.5673, timeZone: 'America/Toronto', utcOffsetHours: -5 },
  { id: 'calgary', countryCode: 'CA', labelTr: 'Calgary', labelEn: 'Calgary', lat: 51.0447, lon: -114.0719, timeZone: 'America/Edmonton', utcOffsetHours: -7 },
  { id: 'ottawa', countryCode: 'CA', labelTr: 'Ottawa', labelEn: 'Ottawa', lat: 45.4215, lon: -75.6972, timeZone: 'America/Toronto', utcOffsetHours: -5 },

  // Switzerland
  { id: 'zurich', countryCode: 'CH', labelTr: 'Zürih', labelEn: 'Zurich', lat: 47.3769, lon: 8.5417, timeZone: 'Europe/Zurich', utcOffsetHours: 1 },
  { id: 'geneva', countryCode: 'CH', labelTr: 'Cenevre', labelEn: 'Geneva', lat: 46.2044, lon: 6.1432, timeZone: 'Europe/Zurich', utcOffsetHours: 1 },
  { id: 'basel', countryCode: 'CH', labelTr: 'Basel', labelEn: 'Basel', lat: 47.5596, lon: 7.5886, timeZone: 'Europe/Zurich', utcOffsetHours: 1 },

  // Cyprus
  { id: 'nicosia', countryCode: 'CY', labelTr: 'Lefkoşa', labelEn: 'Nicosia', lat: 35.1856, lon: 33.3823, timeZone: 'Asia/Nicosia', utcOffsetHours: 2 },
  { id: 'limassol', countryCode: 'CY', labelTr: 'Limasol', labelEn: 'Limassol', lat: 34.7071, lon: 33.0226, timeZone: 'Asia/Nicosia', utcOffsetHours: 2 },
  { id: 'kyrenia', countryCode: 'CY', labelTr: 'Girne', labelEn: 'Kyrenia', lat: 35.3364, lon: 33.3182, timeZone: 'Asia/Nicosia', utcOffsetHours: 2 },

  // Czechia
  { id: 'prague', countryCode: 'CZ', labelTr: 'Prag', labelEn: 'Prague', lat: 50.0755, lon: 14.4378, timeZone: 'Europe/Prague', utcOffsetHours: 1 },

  // Germany
  { id: 'berlin', countryCode: 'DE', labelTr: 'Berlin', labelEn: 'Berlin', lat: 52.52, lon: 13.405, timeZone: 'Europe/Berlin', utcOffsetHours: 1 },
  { id: 'munich', countryCode: 'DE', labelTr: 'Münih', labelEn: 'Munich', lat: 48.1351, lon: 11.582, timeZone: 'Europe/Berlin', utcOffsetHours: 1 },
  { id: 'hamburg', countryCode: 'DE', labelTr: 'Hamburg', labelEn: 'Hamburg', lat: 53.5511, lon: 9.9937, timeZone: 'Europe/Berlin', utcOffsetHours: 1 },
  { id: 'frankfurt', countryCode: 'DE', labelTr: 'Frankfurt', labelEn: 'Frankfurt', lat: 50.1109, lon: 8.6821, timeZone: 'Europe/Berlin', utcOffsetHours: 1 },
  { id: 'cologne', countryCode: 'DE', labelTr: 'Köln', labelEn: 'Cologne', lat: 50.9375, lon: 6.9603, timeZone: 'Europe/Berlin', utcOffsetHours: 1 },
  { id: 'stuttgart', countryCode: 'DE', labelTr: 'Stuttgart', labelEn: 'Stuttgart', lat: 48.7758, lon: 9.1829, timeZone: 'Europe/Berlin', utcOffsetHours: 1 },
  { id: 'dusseldorf', countryCode: 'DE', labelTr: 'Düsseldorf', labelEn: 'Düsseldorf', lat: 51.2277, lon: 6.7735, timeZone: 'Europe/Berlin', utcOffsetHours: 1 },

  // Denmark
  { id: 'copenhagen', countryCode: 'DK', labelTr: 'Kopenhag', labelEn: 'Copenhagen', lat: 55.6761, lon: 12.5683, timeZone: 'Europe/Copenhagen', utcOffsetHours: 1 },

  // Egypt
  { id: 'cairo', countryCode: 'EG', labelTr: 'Kahire', labelEn: 'Cairo', lat: 30.0444, lon: 31.2357, timeZone: 'Africa/Cairo', utcOffsetHours: 2 },
  { id: 'alexandria', countryCode: 'EG', labelTr: 'İskenderiye', labelEn: 'Alexandria', lat: 31.2001, lon: 29.9187, timeZone: 'Africa/Cairo', utcOffsetHours: 2 },

  // Spain
  { id: 'madrid', countryCode: 'ES', labelTr: 'Madrid', labelEn: 'Madrid', lat: 40.4168, lon: -3.7038, timeZone: 'Europe/Madrid', utcOffsetHours: 1 },
  { id: 'barcelona', countryCode: 'ES', labelTr: 'Barselona', labelEn: 'Barcelona', lat: 41.3874, lon: 2.1686, timeZone: 'Europe/Madrid', utcOffsetHours: 1 },
  { id: 'valencia', countryCode: 'ES', labelTr: 'Valensiya', labelEn: 'Valencia', lat: 39.4699, lon: -0.3763, timeZone: 'Europe/Madrid', utcOffsetHours: 1 },
  { id: 'seville', countryCode: 'ES', labelTr: 'Sevilla', labelEn: 'Seville', lat: 37.3891, lon: -5.9845, timeZone: 'Europe/Madrid', utcOffsetHours: 1 },
  { id: 'malaga', countryCode: 'ES', labelTr: 'Malaga', labelEn: 'Málaga', lat: 36.7213, lon: -4.4214, timeZone: 'Europe/Madrid', utcOffsetHours: 1 },

  // Finland
  { id: 'helsinki', countryCode: 'FI', labelTr: 'Helsinki', labelEn: 'Helsinki', lat: 60.1699, lon: 24.9384, timeZone: 'Europe/Helsinki', utcOffsetHours: 2 },

  // France
  { id: 'paris', countryCode: 'FR', labelTr: 'Paris', labelEn: 'Paris', lat: 48.8566, lon: 2.3522, timeZone: 'Europe/Paris', utcOffsetHours: 1 },
  { id: 'lyon', countryCode: 'FR', labelTr: 'Lyon', labelEn: 'Lyon', lat: 45.764, lon: 4.8357, timeZone: 'Europe/Paris', utcOffsetHours: 1 },
  { id: 'marseille', countryCode: 'FR', labelTr: 'Marsilya', labelEn: 'Marseille', lat: 43.2965, lon: 5.3698, timeZone: 'Europe/Paris', utcOffsetHours: 1 },
  { id: 'nice', countryCode: 'FR', labelTr: 'Nice', labelEn: 'Nice', lat: 43.7102, lon: 7.262, timeZone: 'Europe/Paris', utcOffsetHours: 1 },
  { id: 'bordeaux', countryCode: 'FR', labelTr: 'Bordeaux', labelEn: 'Bordeaux', lat: 44.8378, lon: -0.5792, timeZone: 'Europe/Paris', utcOffsetHours: 1 },

  // United Kingdom
  { id: 'london', countryCode: 'GB', labelTr: 'Londra', labelEn: 'London', lat: 51.5074, lon: -0.1278, timeZone: 'Europe/London', utcOffsetHours: 0 },
  { id: 'manchester', countryCode: 'GB', labelTr: 'Manchester', labelEn: 'Manchester', lat: 53.4808, lon: -2.2426, timeZone: 'Europe/London', utcOffsetHours: 0 },
  { id: 'edinburgh', countryCode: 'GB', labelTr: 'Edinburgh', labelEn: 'Edinburgh', lat: 55.9533, lon: -3.1883, timeZone: 'Europe/London', utcOffsetHours: 0 },
  { id: 'birmingham', countryCode: 'GB', labelTr: 'Birmingham', labelEn: 'Birmingham', lat: 52.4862, lon: -1.8904, timeZone: 'Europe/London', utcOffsetHours: 0 },
  { id: 'glasgow', countryCode: 'GB', labelTr: 'Glasgow', labelEn: 'Glasgow', lat: 55.8642, lon: -4.2518, timeZone: 'Europe/London', utcOffsetHours: 0 },
  { id: 'bristol', countryCode: 'GB', labelTr: 'Bristol', labelEn: 'Bristol', lat: 51.4545, lon: -2.5879, timeZone: 'Europe/London', utcOffsetHours: 0 },

  // Greece
  { id: 'athens', countryCode: 'GR', labelTr: 'Atina', labelEn: 'Athens', lat: 37.9838, lon: 23.7275, timeZone: 'Europe/Athens', utcOffsetHours: 2 },
  { id: 'thessaloniki', countryCode: 'GR', labelTr: 'Selanik', labelEn: 'Thessaloniki', lat: 40.6401, lon: 22.9444, timeZone: 'Europe/Athens', utcOffsetHours: 2 },

  // Hungary
  { id: 'budapest', countryCode: 'HU', labelTr: 'Budapeşte', labelEn: 'Budapest', lat: 47.4979, lon: 19.0402, timeZone: 'Europe/Budapest', utcOffsetHours: 1 },

  // Ireland
  { id: 'dublin', countryCode: 'IE', labelTr: 'Dublin', labelEn: 'Dublin', lat: 53.3498, lon: -6.2603, timeZone: 'Europe/Dublin', utcOffsetHours: 0 },

  // India
  { id: 'mumbai', countryCode: 'IN', labelTr: 'Mumbai', labelEn: 'Mumbai', lat: 19.076, lon: 72.8777, timeZone: 'Asia/Kolkata', utcOffsetHours: 5.5 },
  { id: 'newdelhi', countryCode: 'IN', labelTr: 'Yeni Delhi', labelEn: 'New Delhi', lat: 28.6139, lon: 77.209, timeZone: 'Asia/Kolkata', utcOffsetHours: 5.5 },
  { id: 'bengaluru', countryCode: 'IN', labelTr: 'Bengaluru', labelEn: 'Bengaluru', lat: 12.9716, lon: 77.5946, timeZone: 'Asia/Kolkata', utcOffsetHours: 5.5 },
  { id: 'hyderabad', countryCode: 'IN', labelTr: 'Haydarabad', labelEn: 'Hyderabad', lat: 17.385, lon: 78.4867, timeZone: 'Asia/Kolkata', utcOffsetHours: 5.5 },

  // Italy
  { id: 'rome', countryCode: 'IT', labelTr: 'Roma', labelEn: 'Rome', lat: 41.9028, lon: 12.4964, timeZone: 'Europe/Rome', utcOffsetHours: 1 },
  { id: 'milan', countryCode: 'IT', labelTr: 'Milano', labelEn: 'Milan', lat: 45.4642, lon: 9.19, timeZone: 'Europe/Rome', utcOffsetHours: 1 },
  { id: 'florence', countryCode: 'IT', labelTr: 'Floransa', labelEn: 'Florence', lat: 43.7696, lon: 11.2558, timeZone: 'Europe/Rome', utcOffsetHours: 1 },
  { id: 'naples', countryCode: 'IT', labelTr: 'Napoli', labelEn: 'Naples', lat: 40.8518, lon: 14.2681, timeZone: 'Europe/Rome', utcOffsetHours: 1 },
  { id: 'venice', countryCode: 'IT', labelTr: 'Venedik', labelEn: 'Venice', lat: 45.4408, lon: 12.3155, timeZone: 'Europe/Rome', utcOffsetHours: 1 },

  // Japan
  { id: 'tokyo', countryCode: 'JP', labelTr: 'Tokyo', labelEn: 'Tokyo', lat: 35.6762, lon: 139.6503, timeZone: 'Asia/Tokyo', utcOffsetHours: 9 },
  { id: 'osaka', countryCode: 'JP', labelTr: 'Osaka', labelEn: 'Osaka', lat: 34.6937, lon: 135.5023, timeZone: 'Asia/Tokyo', utcOffsetHours: 9 },
  { id: 'kyoto', countryCode: 'JP', labelTr: 'Kyoto', labelEn: 'Kyoto', lat: 35.0116, lon: 135.7681, timeZone: 'Asia/Tokyo', utcOffsetHours: 9 },

  // South Korea
  { id: 'seoul', countryCode: 'KR', labelTr: 'Seul', labelEn: 'Seoul', lat: 37.5665, lon: 126.978, timeZone: 'Asia/Seoul', utcOffsetHours: 9 },
  { id: 'busan', countryCode: 'KR', labelTr: 'Busan', labelEn: 'Busan', lat: 35.1796, lon: 129.0756, timeZone: 'Asia/Seoul', utcOffsetHours: 9 },

  // Mexico
  { id: 'mexicocity', countryCode: 'MX', labelTr: 'Meksiko', labelEn: 'Mexico City', lat: 19.4326, lon: -99.1332, timeZone: 'America/Mexico_City', utcOffsetHours: -6 },
  { id: 'guadalajara', countryCode: 'MX', labelTr: 'Guadalajara', labelEn: 'Guadalajara', lat: 20.6597, lon: -103.3496, timeZone: 'America/Mexico_City', utcOffsetHours: -6 },

  // Netherlands
  { id: 'amsterdam', countryCode: 'NL', labelTr: 'Amsterdam', labelEn: 'Amsterdam', lat: 52.3676, lon: 4.9041, timeZone: 'Europe/Amsterdam', utcOffsetHours: 1 },
  { id: 'rotterdam', countryCode: 'NL', labelTr: 'Rotterdam', labelEn: 'Rotterdam', lat: 51.9244, lon: 4.4777, timeZone: 'Europe/Amsterdam', utcOffsetHours: 1 },
  { id: 'utrecht', countryCode: 'NL', labelTr: 'Utrecht', labelEn: 'Utrecht', lat: 52.0907, lon: 5.1214, timeZone: 'Europe/Amsterdam', utcOffsetHours: 1 },
  { id: 'thehague', countryCode: 'NL', labelTr: 'Lahey', labelEn: 'The Hague', lat: 52.0705, lon: 4.3007, timeZone: 'Europe/Amsterdam', utcOffsetHours: 1 },

  // Norway
  { id: 'oslo', countryCode: 'NO', labelTr: 'Oslo', labelEn: 'Oslo', lat: 59.9139, lon: 10.7522, timeZone: 'Europe/Oslo', utcOffsetHours: 1 },
  { id: 'bergen', countryCode: 'NO', labelTr: 'Bergen', labelEn: 'Bergen', lat: 60.3913, lon: 5.3221, timeZone: 'Europe/Oslo', utcOffsetHours: 1 },

  // New Zealand
  { id: 'auckland', countryCode: 'NZ', labelTr: 'Auckland', labelEn: 'Auckland', lat: -36.8509, lon: 174.7645, timeZone: 'Pacific/Auckland', utcOffsetHours: 12 },
  { id: 'wellington', countryCode: 'NZ', labelTr: 'Wellington', labelEn: 'Wellington', lat: -41.2865, lon: 174.7762, timeZone: 'Pacific/Auckland', utcOffsetHours: 12 },

  // Poland
  { id: 'warsaw', countryCode: 'PL', labelTr: 'Varşova', labelEn: 'Warsaw', lat: 52.2297, lon: 21.0122, timeZone: 'Europe/Warsaw', utcOffsetHours: 1 },
  { id: 'krakow', countryCode: 'PL', labelTr: 'Krakov', labelEn: 'Krakow', lat: 50.0647, lon: 19.945, timeZone: 'Europe/Warsaw', utcOffsetHours: 1 },

  // Portugal
  { id: 'lisbon', countryCode: 'PT', labelTr: 'Lizbon', labelEn: 'Lisbon', lat: 38.7223, lon: -9.1393, timeZone: 'Europe/Lisbon', utcOffsetHours: 0 },
  { id: 'porto', countryCode: 'PT', labelTr: 'Porto', labelEn: 'Porto', lat: 41.1579, lon: -8.6291, timeZone: 'Europe/Lisbon', utcOffsetHours: 0 },

  // Romania
  { id: 'bucharest', countryCode: 'RO', labelTr: 'Bükreş', labelEn: 'Bucharest', lat: 44.4268, lon: 26.1025, timeZone: 'Europe/Bucharest', utcOffsetHours: 2 },

  // Russia
  { id: 'moscow', countryCode: 'RU', labelTr: 'Moskova', labelEn: 'Moscow', lat: 55.7558, lon: 37.6173, timeZone: 'Europe/Moscow', utcOffsetHours: 3 },
  { id: 'saintpetersburg', countryCode: 'RU', labelTr: 'St. Petersburg', labelEn: 'Saint Petersburg', lat: 59.9311, lon: 30.3609, timeZone: 'Europe/Moscow', utcOffsetHours: 3 },

  // Saudi Arabia
  { id: 'riyadh', countryCode: 'SA', labelTr: 'Riyad', labelEn: 'Riyadh', lat: 24.7136, lon: 46.6753, timeZone: 'Asia/Riyadh', utcOffsetHours: 3 },
  { id: 'jeddah', countryCode: 'SA', labelTr: 'Cidde', labelEn: 'Jeddah', lat: 21.4858, lon: 39.1925, timeZone: 'Asia/Riyadh', utcOffsetHours: 3 },

  // Sweden
  { id: 'stockholm', countryCode: 'SE', labelTr: 'Stokholm', labelEn: 'Stockholm', lat: 59.3293, lon: 18.0686, timeZone: 'Europe/Stockholm', utcOffsetHours: 1 },
  { id: 'gothenburg', countryCode: 'SE', labelTr: 'Göteborg', labelEn: 'Gothenburg', lat: 57.7089, lon: 11.9746, timeZone: 'Europe/Stockholm', utcOffsetHours: 1 },

  // Singapore
  { id: 'singapore', countryCode: 'SG', labelTr: 'Singapur', labelEn: 'Singapore', lat: 1.3521, lon: 103.8198, timeZone: 'Asia/Singapore', utcOffsetHours: 8 },

  // Turkey (all 81 provinces preserved)
  { id: 'istanbul', countryCode: 'TR', labelTr: 'İstanbul', labelEn: 'Istanbul', lat: 41.0082, lon: 28.9784, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'ankara', countryCode: 'TR', labelTr: 'Ankara', labelEn: 'Ankara', lat: 39.9334, lon: 32.8597, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'izmir', countryCode: 'TR', labelTr: 'İzmir', labelEn: 'Izmir', lat: 38.4237, lon: 27.1428, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'bursa', countryCode: 'TR', labelTr: 'Bursa', labelEn: 'Bursa', lat: 40.1885, lon: 29.061, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'antalya', countryCode: 'TR', labelTr: 'Antalya', labelEn: 'Antalya', lat: 36.8969, lon: 30.7133, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'adana', countryCode: 'TR', labelTr: 'Adana', labelEn: 'Adana', lat: 37.0, lon: 35.3213, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'adiyaman', countryCode: 'TR', labelTr: 'Adıyaman', labelEn: 'Adiyaman', lat: 37.7648, lon: 38.2786, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'afyonkarahisar', countryCode: 'TR', labelTr: 'Afyonkarahisar', labelEn: 'Afyonkarahisar', lat: 38.7507, lon: 30.5567, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'agri', countryCode: 'TR', labelTr: 'Ağrı', labelEn: 'Agri', lat: 39.7191, lon: 43.0503, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'aksaray', countryCode: 'TR', labelTr: 'Aksaray', labelEn: 'Aksaray', lat: 38.3687, lon: 34.037, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'amasya', countryCode: 'TR', labelTr: 'Amasya', labelEn: 'Amasya', lat: 40.6499, lon: 35.8353, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'ardahan', countryCode: 'TR', labelTr: 'Ardahan', labelEn: 'Ardahan', lat: 41.1105, lon: 42.7022, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'artvin', countryCode: 'TR', labelTr: 'Artvin', labelEn: 'Artvin', lat: 41.1828, lon: 41.8183, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'aydin', countryCode: 'TR', labelTr: 'Aydın', labelEn: 'Aydin', lat: 37.856, lon: 27.8416, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'balikesir', countryCode: 'TR', labelTr: 'Balıkesir', labelEn: 'Balikesir', lat: 39.6484, lon: 27.8826, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'bartin', countryCode: 'TR', labelTr: 'Bartın', labelEn: 'Bartin', lat: 41.6344, lon: 32.3375, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'batman', countryCode: 'TR', labelTr: 'Batman', labelEn: 'Batman', lat: 37.8812, lon: 41.1351, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'bayburt', countryCode: 'TR', labelTr: 'Bayburt', labelEn: 'Bayburt', lat: 40.2552, lon: 40.2249, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'bilecik', countryCode: 'TR', labelTr: 'Bilecik', labelEn: 'Bilecik', lat: 40.1451, lon: 29.9799, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'bingol', countryCode: 'TR', labelTr: 'Bingöl', labelEn: 'Bingol', lat: 38.8855, lon: 40.4966, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'bitlis', countryCode: 'TR', labelTr: 'Bitlis', labelEn: 'Bitlis', lat: 38.4006, lon: 42.1095, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'bolu', countryCode: 'TR', labelTr: 'Bolu', labelEn: 'Bolu', lat: 40.735, lon: 31.6061, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'burdur', countryCode: 'TR', labelTr: 'Burdur', labelEn: 'Burdur', lat: 37.7203, lon: 30.2908, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'canakkale', countryCode: 'TR', labelTr: 'Çanakkale', labelEn: 'Canakkale', lat: 40.1553, lon: 26.4142, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'cankiri', countryCode: 'TR', labelTr: 'Çankırı', labelEn: 'Cankiri', lat: 40.6013, lon: 33.6134, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'corum', countryCode: 'TR', labelTr: 'Çorum', labelEn: 'Corum', lat: 40.5506, lon: 34.9556, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'denizli', countryCode: 'TR', labelTr: 'Denizli', labelEn: 'Denizli', lat: 37.7765, lon: 29.0864, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'diyarbakir', countryCode: 'TR', labelTr: 'Diyarbakır', labelEn: 'Diyarbakir', lat: 37.9144, lon: 40.2306, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'duzce', countryCode: 'TR', labelTr: 'Düzce', labelEn: 'Duzce', lat: 40.8438, lon: 31.1565, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'edirne', countryCode: 'TR', labelTr: 'Edirne', labelEn: 'Edirne', lat: 41.6771, lon: 26.5557, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'elazig', countryCode: 'TR', labelTr: 'Elazığ', labelEn: 'Elazig', lat: 38.681, lon: 39.2264, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'erzincan', countryCode: 'TR', labelTr: 'Erzincan', labelEn: 'Erzincan', lat: 39.75, lon: 39.5, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'erzurum', countryCode: 'TR', labelTr: 'Erzurum', labelEn: 'Erzurum', lat: 39.9043, lon: 41.2679, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'eskisehir', countryCode: 'TR', labelTr: 'Eskişehir', labelEn: 'Eskisehir', lat: 39.7767, lon: 30.5206, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'gaziantep', countryCode: 'TR', labelTr: 'Gaziantep', labelEn: 'Gaziantep', lat: 37.0662, lon: 37.3833, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'giresun', countryCode: 'TR', labelTr: 'Giresun', labelEn: 'Giresun', lat: 40.9128, lon: 38.3895, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'gumushane', countryCode: 'TR', labelTr: 'Gümüşhane', labelEn: 'Gumushane', lat: 40.4603, lon: 39.4814, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'hakkari', countryCode: 'TR', labelTr: 'Hakkari', labelEn: 'Hakkari', lat: 37.5833, lon: 43.7333, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'hatay', countryCode: 'TR', labelTr: 'Hatay', labelEn: 'Hatay', lat: 36.2021, lon: 36.1604, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'igdir', countryCode: 'TR', labelTr: 'Iğdır', labelEn: 'Igdir', lat: 39.9167, lon: 44.0333, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'isparta', countryCode: 'TR', labelTr: 'Isparta', labelEn: 'Isparta', lat: 37.7648, lon: 30.5566, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'kahramanmaras', countryCode: 'TR', labelTr: 'Kahramanmaraş', labelEn: 'Kahramanmaras', lat: 37.5858, lon: 36.9371, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'karabuk', countryCode: 'TR', labelTr: 'Karabük', labelEn: 'Karabuk', lat: 41.2061, lon: 32.6204, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'karaman', countryCode: 'TR', labelTr: 'Karaman', labelEn: 'Karaman', lat: 37.1759, lon: 33.2287, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'kars', countryCode: 'TR', labelTr: 'Kars', labelEn: 'Kars', lat: 40.6013, lon: 43.0975, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'kastamonu', countryCode: 'TR', labelTr: 'Kastamonu', labelEn: 'Kastamonu', lat: 41.3887, lon: 33.7827, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'kayseri', countryCode: 'TR', labelTr: 'Kayseri', labelEn: 'Kayseri', lat: 38.7312, lon: 35.4787, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'kilis', countryCode: 'TR', labelTr: 'Kilis', labelEn: 'Kilis', lat: 36.7184, lon: 37.1212, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'kirikkale', countryCode: 'TR', labelTr: 'Kırıkkale', labelEn: 'Kirikkale', lat: 39.8468, lon: 33.5153, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'kirklareli', countryCode: 'TR', labelTr: 'Kırklareli', labelEn: 'Kirklareli', lat: 41.7333, lon: 27.2167, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'kirsehir', countryCode: 'TR', labelTr: 'Kırşehir', labelEn: 'Kirsehir', lat: 39.1425, lon: 34.1709, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'kocaeli', countryCode: 'TR', labelTr: 'Kocaeli (İzmit)', labelEn: 'Kocaeli', lat: 40.7654, lon: 29.9408, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'konya', countryCode: 'TR', labelTr: 'Konya', labelEn: 'Konya', lat: 37.8746, lon: 32.4932, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'kutahya', countryCode: 'TR', labelTr: 'Kütahya', labelEn: 'Kutahya', lat: 39.4167, lon: 29.9833, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'malatya', countryCode: 'TR', labelTr: 'Malatya', labelEn: 'Malatya', lat: 38.3552, lon: 38.3095, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'manisa', countryCode: 'TR', labelTr: 'Manisa', labelEn: 'Manisa', lat: 38.6191, lon: 27.4289, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'mardin', countryCode: 'TR', labelTr: 'Mardin', labelEn: 'Mardin', lat: 37.3212, lon: 40.7245, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'mersin', countryCode: 'TR', labelTr: 'Mersin', labelEn: 'Mersin', lat: 36.8121, lon: 34.6415, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'mugla', countryCode: 'TR', labelTr: 'Muğla', labelEn: 'Mugla', lat: 37.2153, lon: 28.3636, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'mus', countryCode: 'TR', labelTr: 'Muş', labelEn: 'Mus', lat: 38.7432, lon: 41.5064, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'nevsehir', countryCode: 'TR', labelTr: 'Nevşehir', labelEn: 'Nevsehir', lat: 38.6244, lon: 34.7239, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'nigde', countryCode: 'TR', labelTr: 'Niğde', labelEn: 'Nigde', lat: 37.9667, lon: 34.6833, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'ordu', countryCode: 'TR', labelTr: 'Ordu', labelEn: 'Ordu', lat: 40.9839, lon: 37.8764, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'osmaniye', countryCode: 'TR', labelTr: 'Osmaniye', labelEn: 'Osmaniye', lat: 37.0742, lon: 36.2478, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'rize', countryCode: 'TR', labelTr: 'Rize', labelEn: 'Rize', lat: 41.0201, lon: 40.5234, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'sakarya', countryCode: 'TR', labelTr: 'Sakarya', labelEn: 'Sakarya', lat: 40.7569, lon: 30.3783, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'samsun', countryCode: 'TR', labelTr: 'Samsun', labelEn: 'Samsun', lat: 41.2867, lon: 36.33, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'sanliurfa', countryCode: 'TR', labelTr: 'Şanlıurfa', labelEn: 'Sanliurfa', lat: 37.1674, lon: 38.7955, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'siirt', countryCode: 'TR', labelTr: 'Siirt', labelEn: 'Siirt', lat: 37.9333, lon: 41.95, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'sinop', countryCode: 'TR', labelTr: 'Sinop', labelEn: 'Sinop', lat: 42.0231, lon: 35.1531, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'sirnak', countryCode: 'TR', labelTr: 'Şırnak', labelEn: 'Sirnak', lat: 37.5164, lon: 42.4611, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'sivas', countryCode: 'TR', labelTr: 'Sivas', labelEn: 'Sivas', lat: 39.7477, lon: 37.0179, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'tekirdag', countryCode: 'TR', labelTr: 'Tekirdağ', labelEn: 'Tekirdag', lat: 40.9833, lon: 27.5167, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'tokat', countryCode: 'TR', labelTr: 'Tokat', labelEn: 'Tokat', lat: 40.3167, lon: 36.55, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'trabzon', countryCode: 'TR', labelTr: 'Trabzon', labelEn: 'Trabzon', lat: 41.0027, lon: 39.7168, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'tunceli', countryCode: 'TR', labelTr: 'Tunceli', labelEn: 'Tunceli', lat: 39.1079, lon: 39.5401, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'usak', countryCode: 'TR', labelTr: 'Uşak', labelEn: 'Usak', lat: 38.6823, lon: 29.4082, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'van', countryCode: 'TR', labelTr: 'Van', labelEn: 'Van', lat: 38.4891, lon: 43.4089, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'yalova', countryCode: 'TR', labelTr: 'Yalova', labelEn: 'Yalova', lat: 40.65, lon: 29.2667, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'yozgat', countryCode: 'TR', labelTr: 'Yozgat', labelEn: 'Yozgat', lat: 39.8181, lon: 34.8147, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },
  { id: 'zonguldak', countryCode: 'TR', labelTr: 'Zonguldak', labelEn: 'Zonguldak', lat: 41.4564, lon: 31.7987, timeZone: 'Europe/Istanbul', utcOffsetHours: 3 },

  // United States
  { id: 'newyork', countryCode: 'US', labelTr: 'New York', labelEn: 'New York', lat: 40.7128, lon: -74.006, timeZone: 'America/New_York', utcOffsetHours: -5 },
  { id: 'losangeles', countryCode: 'US', labelTr: 'Los Angeles', labelEn: 'Los Angeles', lat: 34.0522, lon: -118.2437, timeZone: 'America/Los_Angeles', utcOffsetHours: -8 },
  { id: 'chicago', countryCode: 'US', labelTr: 'Chicago', labelEn: 'Chicago', lat: 41.8781, lon: -87.6298, timeZone: 'America/Chicago', utcOffsetHours: -6 },
  { id: 'sanfrancisco', countryCode: 'US', labelTr: 'San Francisco', labelEn: 'San Francisco', lat: 37.7749, lon: -122.4194, timeZone: 'America/Los_Angeles', utcOffsetHours: -8 },
  { id: 'miami', countryCode: 'US', labelTr: 'Miami', labelEn: 'Miami', lat: 25.7617, lon: -80.1918, timeZone: 'America/New_York', utcOffsetHours: -5 },
  { id: 'houston', countryCode: 'US', labelTr: 'Houston', labelEn: 'Houston', lat: 29.7604, lon: -95.3698, timeZone: 'America/Chicago', utcOffsetHours: -6 },
  { id: 'seattle', countryCode: 'US', labelTr: 'Seattle', labelEn: 'Seattle', lat: 47.6062, lon: -122.3321, timeZone: 'America/Los_Angeles', utcOffsetHours: -8 },
  { id: 'boston', countryCode: 'US', labelTr: 'Boston', labelEn: 'Boston', lat: 42.3601, lon: -71.0589, timeZone: 'America/New_York', utcOffsetHours: -5 },
  { id: 'austin', countryCode: 'US', labelTr: 'Austin', labelEn: 'Austin', lat: 30.2672, lon: -97.7431, timeZone: 'America/Chicago', utcOffsetHours: -6 },
  { id: 'denver', countryCode: 'US', labelTr: 'Denver', labelEn: 'Denver', lat: 39.7392, lon: -104.9903, timeZone: 'America/Denver', utcOffsetHours: -7 },
  { id: 'phoenix', countryCode: 'US', labelTr: 'Phoenix', labelEn: 'Phoenix', lat: 33.4484, lon: -112.074, timeZone: 'America/Phoenix', utcOffsetHours: -7 },
  { id: 'honolulu', countryCode: 'US', labelTr: 'Honolulu', labelEn: 'Honolulu', lat: 21.3069, lon: -157.8583, timeZone: 'Pacific/Honolulu', utcOffsetHours: -10 },

  // South Africa
  { id: 'capetown', countryCode: 'ZA', labelTr: 'Cape Town', labelEn: 'Cape Town', lat: -33.9249, lon: 18.4241, timeZone: 'Africa/Johannesburg', utcOffsetHours: 2 },
  { id: 'johannesburg', countryCode: 'ZA', labelTr: 'Johannesburg', labelEn: 'Johannesburg', lat: -26.2041, lon: 28.0473, timeZone: 'Africa/Johannesburg', utcOffsetHours: 2 },
];

export function getCountryByCode(code: string): AstroCountry | undefined {
  return ASTRO_COUNTRIES.find((c) => c.code === code);
}

export function getCityById(id?: string): AstroCity {
  return ASTRO_CITIES.find((c) => c.id === id) || ASTRO_CITIES.find((c) => c.id === 'istanbul') || ASTRO_CITIES[0];
}

export function getCitiesByCountry(countryCode: string): AstroCity[] {
  return ASTRO_CITIES.filter((c) => c.countryCode === countryCode);
}

/**
 * Infers a global-friendly default birth city from the user's browser IANA timezone,
 * falling back cleanly to Istanbul (TR) or New York (EN) when unmatched.
 */
export function detectDefaultCityId(lang: Language): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) {
      const exact = ASTRO_CITIES.find((c) => c.timeZone === tz);
      if (exact) return exact.id;
    }
  } catch {
    // Ignore Intl errors
  }
  return lang === 'tr' ? 'istanbul' : 'newyork';
}
