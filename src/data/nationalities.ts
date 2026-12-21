export type NationRegion = 'arab-africa' | 'europe' | 'americas' | 'asia-oceania';

export type FlagLayout =
  | 'h3'
  | 'v3'
  | 'h2'
  | 'v2'
  | 'solid'
  | 'cross'
  | 'nordic'
  | 'saltire'
  | 'diag'
  | 'tri-h3'
  | 'tri-h2'
  | 'canton-h'
  | 'span-h3'
  | 'canada';

export type FlagEmblem =
  | 'star'
  | 'crescent'
  | 'circle'
  | 'diamond'
  | 'sun'
  | 'maple'
  | 'cedar'
  | 'crest'
  | 'stars'
  | 'cross-sm';

export interface NationalityInfo {
  name: string;
  nameEn: string;
  code: string;
  region: NationRegion;
  layout: FlagLayout;
  colors: string[];
  emblem?: FlagEmblem;
  emblemColor?: string;
}

type CompactNation = [
  name: string,
  nameEn: string,
  code: string,
  region: NationRegion,
  layout: FlagLayout,
  colors: string[],
  emblem?: FlagEmblem,
  emblemColor?: string,
];

const RAW_NATIONS: CompactNation[] = [
  // الدول العربية وافريقيا
  ['مصر', 'Egypt', 'EG', 'arab-africa', 'h3', ['#CE1126', '#FFFFFF', '#000000'], 'crest', '#C09300'],
  ['السعودية', 'Saudi Arabia', 'SA', 'arab-africa', 'solid', ['#006C35'], 'crescent', '#FFFFFF'],
  ['المغرب', 'Morocco', 'MA', 'arab-africa', 'solid', ['#C1272D'], 'star', '#006233'],
  ['الجزائر', 'Algeria', 'DZ', 'arab-africa', 'v2', ['#006233', '#FFFFFF'], 'crescent', '#D21034'],
  ['تونس', 'Tunisia', 'TN', 'arab-africa', 'solid', ['#E70013'], 'crescent', '#FFFFFF'],
  ['الامارات', 'UAE', 'AE', 'arab-africa', 'tri-h3', ['#00732F', '#FFFFFF', '#000000', '#FF0000']],
  ['قطر', 'Qatar', 'QA', 'arab-africa', 'v2', ['#FFFFFF', '#8D1B3D']],
  ['العراق', 'Iraq', 'IQ', 'arab-africa', 'h3', ['#CE1126', '#FFFFFF', '#000000'], 'stars', '#007A3D'],
  ['الاردن', 'Jordan', 'JO', 'arab-africa', 'tri-h3', ['#000000', '#FFFFFF', '#007A3D', '#CE1126'], 'star', '#FFFFFF'],
  ['فلسطين', 'Palestine', 'PS', 'arab-africa', 'tri-h3', ['#000000', '#FFFFFF', '#007A3D', '#CE1126']],
  ['لبنان', 'Lebanon', 'LB', 'arab-africa', 'span-h3', ['#ED1C24', '#FFFFFF'], 'cedar', '#00A651'],
  ['سوريا', 'Syria', 'SY', 'arab-africa', 'h3', ['#CE1126', '#FFFFFF', '#000000'], 'stars', '#007A3D'],
  ['الكويت', 'Kuwait', 'KW', 'arab-africa', 'tri-h3', ['#007A3D', '#FFFFFF', '#CE1126', '#000000']],
  ['البحرين', 'Bahrain', 'BH', 'arab-africa', 'v2', ['#FFFFFF', '#CE1126']],
  ['عمان', 'Oman', 'OM', 'arab-africa', 'tri-h3', ['#FFFFFF', '#DB161B', '#008000', '#DB161B']],
  ['اليمن', 'Yemen', 'YE', 'arab-africa', 'h3', ['#CE1126', '#FFFFFF', '#000000']],
  ['ليبيا', 'Libya', 'LY', 'arab-africa', 'span-h3', ['#E70013', '#000000', '#239E46'], 'crescent', '#FFFFFF'],
  ['السودان', 'Sudan', 'SD', 'arab-africa', 'tri-h3', ['#D21034', '#FFFFFF', '#000000', '#007229']],
  ['موريتانيا', 'Mauritania', 'MR', 'arab-africa', 'span-h3', ['#D01C1F', '#00A95C'], 'crescent', '#FFD700'],
  ['الصومال', 'Somalia', 'SO', 'arab-africa', 'solid', ['#4189DD'], 'star', '#FFFFFF'],
  ['جيبوتي', 'Djibouti', 'DJ', 'arab-africa', 'tri-h2', ['#6AB2E7', '#12AD2B', '#FFFFFF'], 'star', '#D7141A'],
  ['جزر القمر', 'Comoros', 'KM', 'arab-africa', 'tri-h3', ['#FFC61E', '#FFFFFF', '#3D8E33', '#3A75C4']],

  // باقي دول افريقيا
  ['نيجيريا', 'Nigeria', 'NG', 'arab-africa', 'v3', ['#008751', '#FFFFFF', '#008751']],
  ['السنغال', 'Senegal', 'SN', 'arab-africa', 'v3', ['#00853F', '#FDEF42', '#E31B23'], 'star', '#00853F'],
  ['كوت ديفوار', 'Ivory Coast', 'CI', 'arab-africa', 'v3', ['#F77F00', '#FFFFFF', '#009E60']],
  ['الكاميرون', 'Cameroon', 'CM', 'arab-africa', 'v3', ['#007A5E', '#CE1126', '#FCD116'], 'star', '#FCD116'],
  ['غانا', 'Ghana', 'GH', 'arab-africa', 'h3', ['#CF0921', '#FCD20F', '#006B3D'], 'star', '#000000'],
  ['مالي', 'Mali', 'ML', 'arab-africa', 'v3', ['#14B53A', '#FCD116', '#CE1126']],
  ['بوركينا فاسو', 'Burkina Faso', 'BF', 'arab-africa', 'h2', ['#EF2B2D', '#009E49'], 'star', '#FCD116'],
  ['غينيا', 'Guinea', 'GN', 'arab-africa', 'v3', ['#CE1126', '#FCD116', '#009460']],
  ['جنوب افريقيا', 'South Africa', 'ZA', 'arab-africa', 'tri-h3', ['#E03C31', '#007749', '#001489', '#000000']],
  ['الكونغو الديمقراطية', 'DR Congo', 'CD', 'arab-africa', 'diag', ['#007FFF', '#CE1021', '#F7D618'], 'star', '#F7D618'],
  ['الكونغو', 'Congo', 'CG', 'arab-africa', 'diag', ['#009543', '#DC241F', '#FBDE4A']],
  ['الغابون', 'Gabon', 'GA', 'arab-africa', 'h3', ['#009E60', '#FCD116', '#3A75C4']],
  ['انغولا', 'Angola', 'AO', 'arab-africa', 'h2', ['#CC092F', '#000000'], 'crest', '#FFCB00'],
  ['زامبيا', 'Zambia', 'ZM', 'arab-africa', 'solid', ['#198A00'], 'crest', '#EF7D00'],
  ['زيمبابوي', 'Zimbabwe', 'ZW', 'arab-africa', 'tri-h3', ['#006400', '#FFD200', '#D40000', '#FFFFFF']],
  ['كينيا', 'Kenya', 'KE', 'arab-africa', 'h3', ['#000000', '#BB0000', '#006600'], 'crest', '#FFFFFF'],
  ['اوغندا', 'Uganda', 'UG', 'arab-africa', 'h3', ['#000000', '#FCDC04', '#D90000'], 'circle', '#FFFFFF'],
  ['تنزانيا', 'Tanzania', 'TZ', 'arab-africa', 'diag', ['#1EB53A', '#00A3DD', '#000000']],
  ['اثيوبيا', 'Ethiopia', 'ET', 'arab-africa', 'h3', ['#078930', '#FCDD09', '#DA121A'], 'circle', '#0F47AF'],
  ['الراس الاخضر', 'Cape Verde', 'CV', 'arab-africa', 'span-h3', ['#003893', '#FFFFFF', '#CF2027'], 'stars', '#F7D116'],
  ['غينيا الاستوائية', 'Equatorial Guinea', 'GQ', 'arab-africa', 'tri-h3', ['#3E9A00', '#FFFFFF', '#E32118', '#0073CE']],
  ['توغو', 'Togo', 'TG', 'arab-africa', 'canton-h', ['#006A4E', '#FFCE00', '#D21034'], 'star', '#FFFFFF'],
  ['بنين', 'Benin', 'BJ', 'arab-africa', 'tri-h2', ['#FCD116', '#E8112D', '#008751']],
  ['النيجر', 'Niger', 'NE', 'arab-africa', 'h3', ['#E05206', '#FFFFFF', '#0DB02B'], 'circle', '#E05206'],
  ['غامبيا', 'Gambia', 'GM', 'arab-africa', 'h3', ['#CE1126', '#0C1C8C', '#3A7728']],
  ['سيراليون', 'Sierra Leone', 'SL', 'arab-africa', 'h3', ['#1EB53A', '#FFFFFF', '#0072C6']],
  ['ليبيريا', 'Liberia', 'LR', 'arab-africa', 'canton-h', ['#BF0A30', '#FFFFFF', '#002868'], 'star', '#FFFFFF'],
  ['غينيا بيساو', 'Guinea-Bissau', 'GW', 'arab-africa', 'tri-h2', ['#FCD116', '#009E49', '#CE1126'], 'star', '#000000'],
  ['موزمبيق', 'Mozambique', 'MZ', 'arab-africa', 'tri-h3', ['#007168', '#000000', '#FCE100', '#D21034']],
  ['ناميبيا', 'Namibia', 'NA', 'arab-africa', 'diag', ['#003580', '#009543', '#D21034'], 'sun', '#FFCE00'],
  ['بوتسوانا', 'Botswana', 'BW', 'arab-africa', 'span-h3', ['#75AADB', '#000000']],
  ['مدغشقر', 'Madagascar', 'MG', 'arab-africa', 'tri-h2', ['#FC3D32', '#007E3A', '#FFFFFF']],
  ['رواندا', 'Rwanda', 'RW', 'arab-africa', 'h3', ['#00A1DE', '#FAD201', '#20603D'], 'sun', '#FAD201'],
  ['بوروندي', 'Burundi', 'BI', 'arab-africa', 'saltire', ['#CE1126', '#1EB53A'], 'circle', '#FFFFFF'],
  ['تشاد', 'Chad', 'TD', 'arab-africa', 'v3', ['#002664', '#FECB00', '#C60C30']],
  ['افريقيا الوسطى', 'Central African Republic', 'CF', 'arab-africa', 'h3', ['#003082', '#FFFFFF', '#289728'], 'crest', '#D21034'],
  ['مالاوي', 'Malawi', 'MW', 'arab-africa', 'h3', ['#000000', '#CE1126', '#339E35'], 'sun', '#CE1126'],
  ['موريشيوس', 'Mauritius', 'MU', 'arab-africa', 'h3', ['#EA2839', '#1A206D', '#00A551']],
  ['سيشل', 'Seychelles', 'SC', 'arab-africa', 'diag', ['#003F87', '#007A3D', '#FCD856']],
  ['ليسوتو', 'Lesotho', 'LS', 'arab-africa', 'h3', ['#00209F', '#FFFFFF', '#009543'], 'crest', '#000000'],
  ['اسواتيني', 'Eswatini', 'SZ', 'arab-africa', 'span-h3', ['#3E5EB9', '#B10C0C'], 'crest', '#FFFFFF'],
  ['جنوب السودان', 'South Sudan', 'SS', 'arab-africa', 'tri-h3', ['#000000', '#DA121A', '#078930', '#0F47AF'], 'star', '#FCDD09'],
  ['اريتريا', 'Eritrea', 'ER', 'arab-africa', 'tri-h2', ['#12AD2B', '#4189DD', '#EA0437']],
  ['ساو تومي وبرينسيب', 'Sao Tome and Principe', 'ST', 'arab-africa', 'tri-h3', ['#12AD2B', '#FFCE00', '#12AD2B', '#D21034']],

  // اوروبا
  ['فرنسا', 'France', 'FR', 'europe', 'v3', ['#002395', '#FFFFFF', '#ED2939']],
  ['انجلترا', 'England', 'GB-ENG', 'europe', 'cross', ['#FFFFFF', '#CE1124']],
  ['اسبانيا', 'Spain', 'ES', 'europe', 'span-h3', ['#AA151B', '#F1BF00'], 'crest', '#AA151B'],
  ['المانيا', 'Germany', 'DE', 'europe', 'h3', ['#000000', '#DD0000', '#FFCE00']],
  ['ايطاليا', 'Italy', 'IT', 'europe', 'v3', ['#009246', '#FFFFFF', '#CE2B37']],
  ['البرتغال', 'Portugal', 'PT', 'europe', 'v2', ['#006600', '#FF0000'], 'crest', '#FFCC00'],
  ['هولندا', 'Netherlands', 'NL', 'europe', 'h3', ['#AE1C28', '#FFFFFF', '#21468B']],
  ['بلجيكا', 'Belgium', 'BE', 'europe', 'v3', ['#000000', '#FAE042', '#ED2939']],
  ['كرواتيا', 'Croatia', 'HR', 'europe', 'h3', ['#FF0000', '#FFFFFF', '#171796'], 'crest', '#FF0000'],
  ['النرويج', 'Norway', 'NO', 'europe', 'nordic', ['#BA0C2F', '#FFFFFF', '#00205B']],
  ['السويد', 'Sweden', 'SE', 'europe', 'nordic', ['#006AA7', '#FECC00']],
  ['الدنمارك', 'Denmark', 'DK', 'europe', 'nordic', ['#C8102E', '#FFFFFF']],
  ['فنلندا', 'Finland', 'FI', 'europe', 'nordic', ['#FFFFFF', '#003580']],
  ['ايسلندا', 'Iceland', 'IS', 'europe', 'nordic', ['#02529C', '#FFFFFF', '#DC1E35']],
  ['سويسرا', 'Switzerland', 'CH', 'europe', 'solid', ['#FF0000'], 'cross-sm', '#FFFFFF'],
  ['النمسا', 'Austria', 'AT', 'europe', 'h3', ['#ED2939', '#FFFFFF', '#ED2939']],
  ['بولندا', 'Poland', 'PL', 'europe', 'h2', ['#FFFFFF', '#DC143C']],
  ['اوكرانيا', 'Ukraine', 'UA', 'europe', 'h2', ['#005BBB', '#FFD500']],
  ['تركيا', 'Turkey', 'TR', 'europe', 'solid', ['#E30A17'], 'crescent', '#FFFFFF'],
  ['اسكتلندا', 'Scotland', 'GB-SCT', 'europe', 'saltire', ['#005EB8', '#FFFFFF']],
  ['ويلز', 'Wales', 'GB-WLS', 'europe', 'h2', ['#FFFFFF', '#00AD36'], 'crest', '#D30731'],
  ['ايرلندا الشمالية', 'Northern Ireland', 'GB-NIR', 'europe', 'cross', ['#FFFFFF', '#CE1124'], 'star', '#FFFFFF'],
  ['جمهورية ايرلندا', 'Ireland', 'IE', 'europe', 'v3', ['#169B62', '#FFFFFF', '#FF883E']],
  ['المملكة المتحدة', 'United Kingdom', 'GB', 'europe', 'cross', ['#012169', '#FFFFFF', '#C8102E']],
  ['صربيا', 'Serbia', 'RS', 'europe', 'h3', ['#C6363C', '#0C4076', '#FFFFFF'], 'crest', '#FFD700'],
  ['سلوفينيا', 'Slovenia', 'SI', 'europe', 'h3', ['#FFFFFF', '#005DA4', '#ED1C24']],
  ['سلوفاكيا', 'Slovakia', 'SK', 'europe', 'h3', ['#FFFFFF', '#0B4EA2', '#EE1C25'], 'crest', '#EE1C25'],
  ['التشيك', 'Czech Republic', 'CZ', 'europe', 'tri-h2', ['#FFFFFF', '#D7141A', '#11457E']],
  ['المجر', 'Hungary', 'HU', 'europe', 'h3', ['#CE2939', '#FFFFFF', '#477050']],
  ['رومانيا', 'Romania', 'RO', 'europe', 'v3', ['#002B7F', '#FCD116', '#CE1126']],
  ['بلغاريا', 'Bulgaria', 'BG', 'europe', 'h3', ['#FFFFFF', '#00966E', '#D62612']],
  ['اليونان', 'Greece', 'GR', 'europe', 'canton-h', ['#0D5EAF', '#FFFFFF', '#0D5EAF']],
  ['روسيا', 'Russia', 'RU', 'europe', 'h3', ['#FFFFFF', '#0039A6', '#D52B1E']],
  ['البوسنة والهرسك', 'Bosnia and Herzegovina', 'BA', 'europe', 'diag', ['#002395', '#FECB00'], 'stars', '#FFFFFF'],
  ['مقدونيا الشمالية', 'North Macedonia', 'MK', 'europe', 'solid', ['#D20000'], 'sun', '#FFE600'],
  ['البانيا', 'Albania', 'AL', 'europe', 'solid', ['#E41E20'], 'crest', '#000000'],
  ['كوسوفو', 'Kosovo', 'XK', 'europe', 'solid', ['#244AA5'], 'stars', '#D0A650'],
  ['الجبل الاسود', 'Montenegro', 'ME', 'europe', 'solid', ['#C40308'], 'crest', '#D4AF37'],
  ['جورجيا', 'Georgia', 'GE', 'europe', 'cross', ['#FFFFFF', '#FF0000']],
  ['ارمينيا', 'Armenia', 'AM', 'europe', 'h3', ['#D90012', '#0033A0', '#F2A800']],
  ['اذربيجان', 'Azerbaijan', 'AZ', 'europe', 'h3', ['#00B5E2', '#EF3340', '#509E2F'], 'crescent', '#FFFFFF'],
  ['اسرائيل', 'Israel', 'IL', 'europe', 'h3', ['#FFFFFF', '#0038B8', '#FFFFFF']],
  ['قبرص', 'Cyprus', 'CY', 'europe', 'solid', ['#FFFFFF'], 'crest', '#D57800'],
  ['لوكسمبورغ', 'Luxembourg', 'LU', 'europe', 'h3', ['#EF3340', '#FFFFFF', '#00A3E0']],
  ['بيلاروسيا', 'Belarus', 'BY', 'europe', 'h2', ['#CF101A', '#007C30']],
  ['مولدوفا', 'Moldova', 'MD', 'europe', 'v3', ['#003DA5', '#FFD200', '#CC092F']],
  ['ليتوانيا', 'Lithuania', 'LT', 'europe', 'h3', ['#FDB913', '#006A44', '#C1272D']],
  ['لاتفيا', 'Latvia', 'LV', 'europe', 'span-h3', ['#9E3039', '#FFFFFF']],
  ['استونيا', 'Estonia', 'EE', 'europe', 'h3', ['#0072CE', '#000000', '#FFFFFF']],
  ['مالطا', 'Malta', 'MT', 'europe', 'v2', ['#FFFFFF', '#CF142B']],
  ['اندورا', 'Andorra', 'AD', 'europe', 'v3', ['#0018A8', '#FEDF00', '#D0103A']],
  ['سان مارينو', 'San Marino', 'SM', 'europe', 'h2', ['#FFFFFF', '#5EB6E4']],
  ['ليختنشتاين', 'Liechtenstein', 'LI', 'europe', 'h2', ['#002B7F', '#CE1126']],
  ['موناكو', 'Monaco', 'MC', 'europe', 'h2', ['#CE1126', '#FFFFFF']],
  ['جبل طارق', 'Gibraltar', 'GI', 'europe', 'h2', ['#FFFFFF', '#DA000C']],
  ['جزر فارو', 'Faroe Islands', 'FO', 'europe', 'nordic', ['#FFFFFF', '#005EB8', '#EF3340']],
  ['كازاخستان', 'Kazakhstan', 'KZ', 'europe', 'solid', ['#00AFCA'], 'sun', '#FEC50C'],

  // الامريكتين والبحر الكاريبي
  ['الارجنتين', 'Argentina', 'AR', 'americas', 'h3', ['#74ACDF', '#FFFFFF', '#74ACDF'], 'sun', '#F6B40E'],
  ['البرازيل', 'Brazil', 'BR', 'americas', 'solid', ['#009C3B'], 'diamond', '#FFDF00'],
  ['اوروغواي', 'Uruguay', 'UY', 'americas', 'canton-h', ['#FFFFFF', '#0038A8', '#FFFFFF'], 'sun', '#FCD116'],
  ['كولومبيا', 'Colombia', 'CO', 'americas', 'span-h3', ['#FCD116', '#003893', '#CE1126']],
  ['تشيلي', 'Chile', 'CL', 'americas', 'canton-h', ['#FFFFFF', '#D52B1E', '#0039A6'], 'star', '#FFFFFF'],
  ['الاكوادور', 'Ecuador', 'EC', 'americas', 'span-h3', ['#FFD100', '#0072CE', '#EF3340'], 'crest', '#F59E0B'],
  ['بيرو', 'Peru', 'PE', 'americas', 'v3', ['#D91023', '#FFFFFF', '#D91023']],
  ['باراغواي', 'Paraguay', 'PY', 'americas', 'h3', ['#D52B1E', '#FFFFFF', '#0038A8'], 'crest', '#FACC15'],
  ['فنزويلا', 'Venezuela', 'VE', 'americas', 'h3', ['#FCE300', '#00247D', '#CF142B'], 'stars', '#FFFFFF'],
  ['بوليفيا', 'Bolivia', 'BO', 'americas', 'h3', ['#D52B1E', '#F9E300', '#007934']],
  ['الولايات المتحدة', 'United States', 'US', 'americas', 'canton-h', ['#B22234', '#FFFFFF', '#3C3B6E'], 'stars', '#FFFFFF'],
  ['كندا', 'Canada', 'CA', 'americas', 'canada', ['#FF0000', '#FFFFFF'], 'maple', '#FF0000'],
  ['المكسيك', 'Mexico', 'MX', 'americas', 'v3', ['#006847', '#FFFFFF', '#CE1126'], 'crest', '#78350F'],
  ['كوستاريكا', 'Costa Rica', 'CR', 'americas', 'span-h3', ['#002B7F', '#CE1126']],
  ['بنما', 'Panama', 'PA', 'americas', 'h2', ['#FFFFFF', '#D21034'], 'star', '#005293'],
  ['جامايكا', 'Jamaica', 'JM', 'americas', 'saltire', ['#009B3A', '#FED100']],
  ['هندوراس', 'Honduras', 'HN', 'americas', 'h3', ['#00BCE4', '#FFFFFF', '#00BCE4'], 'stars', '#00BCE4'],
  ['السلفادور', 'El Salvador', 'SV', 'americas', 'h3', ['#0F47AF', '#FFFFFF', '#0F47AF'], 'crest', '#FACC15'],
  ['غواتيمالا', 'Guatemala', 'GT', 'americas', 'v3', ['#4997D0', '#FFFFFF', '#4997D0'], 'crest', '#16A34A'],
  ['نيكاراغوا', 'Nicaragua', 'NI', 'americas', 'h3', ['#0067C6', '#FFFFFF', '#0067C6'], 'crest', '#FACC15'],
  ['كوبا', 'Cuba', 'CU', 'americas', 'tri-h3', ['#002A8F', '#FFFFFF', '#002A8F', '#CF142B'], 'star', '#FFFFFF'],
  ['هايتي', 'Haiti', 'HT', 'americas', 'h2', ['#00209F', '#D21034'], 'crest', '#FFFFFF'],
  ['جمهورية الدومينيكان', 'Dominican Republic', 'DO', 'americas', 'cross', ['#002D62', '#FFFFFF', '#CE1126']],
  ['ترينيداد وتوباغو', 'Trinidad and Tobago', 'TT', 'americas', 'diag', ['#CE1126', '#CE1126', '#000000']],
  ['سورينام', 'Suriname', 'SR', 'americas', 'span-h3', ['#377E3F', '#B40A2D'], 'star', '#ECC81D'],
  ['غيانا', 'Guyana', 'GY', 'americas', 'tri-h3', ['#009E49', '#FCD116', '#009E49', '#CE1126']],
  ['بليز', 'Belize', 'BZ', 'americas', 'span-h3', ['#D90F19', '#171696'], 'circle', '#FFFFFF'],
  ['باربادوس', 'Barbados', 'BB', 'americas', 'v3', ['#00267F', '#FFC726', '#00267F'], 'crest', '#000000'],
  ['جزر البهاما', 'Bahamas', 'BS', 'americas', 'tri-h3', ['#00778B', '#FFC72C', '#00778B', '#000000']],
  ['كوراساو', 'Curacao', 'CW', 'americas', 'span-h3', ['#002B7F', '#F9E814'], 'stars', '#FFFFFF'],
  ['بورتوريكو', 'Puerto Rico', 'PR', 'americas', 'tri-h3', ['#ED0000', '#FFFFFF', '#ED0000', '#0050F0'], 'star', '#FFFFFF'],
  ['غرينادا', 'Grenada', 'GD', 'americas', 'diag', ['#CE1126', '#FCD116', '#007A5E'], 'star', '#FCD116'],
  ['سانت لوسيا', 'Saint Lucia', 'LC', 'americas', 'solid', ['#66CCFF'], 'crest', '#FCD116'],
  ['سانت كيتس ونيفيس', 'Saint Kitts and Nevis', 'KN', 'americas', 'diag', ['#009E49', '#CE1126', '#000000'], 'stars', '#FFFFFF'],
  ['انتيغوا وباربودا', 'Antigua and Barbuda', 'AG', 'americas', 'solid', ['#CE1126'], 'sun', '#FCD116'],
  ['دومينيكا', 'Dominica', 'DM', 'americas', 'cross', ['#006B3F', '#FCD116'], 'circle', '#D41C30'],
  ['سانت فينسنت والغرينادين', 'Saint Vincent and the Grenadines', 'VC', 'americas', 'v3', ['#00267F', '#FCD116', '#009E60'], 'diamond', '#009E60'],

  // اسيا واوقيانوسيا
  ['اليابان', 'Japan', 'JP', 'asia-oceania', 'solid', ['#FFFFFF'], 'circle', '#BC002D'],
  ['كوريا الجنوبية', 'South Korea', 'KR', 'asia-oceania', 'solid', ['#FFFFFF'], 'circle', '#CD2E3A'],
  ['ايران', 'Iran', 'IR', 'asia-oceania', 'h3', ['#239F40', '#FFFFFF', '#DA0000'], 'crest', '#DA0000'],
  ['استراليا', 'Australia', 'AU', 'asia-oceania', 'canton-h', ['#00008B', '#00008B', '#FF0000'], 'stars', '#FFFFFF'],
  ['نيوزيلندا', 'New Zealand', 'NZ', 'asia-oceania', 'canton-h', ['#00247D', '#00247D', '#CC142B'], 'stars', '#CC142B'],
  ['الصين', 'China', 'CN', 'asia-oceania', 'solid', ['#DE2910'], 'stars', '#FFDE00'],
  ['الهند', 'India', 'IN', 'asia-oceania', 'h3', ['#FF9933', '#FFFFFF', '#138808'], 'circle', '#000080'],
  ['اوزبكستان', 'Uzbekistan', 'UZ', 'asia-oceania', 'h3', ['#0099B5', '#FFFFFF', '#1EB53A']],
  ['تايلاند', 'Thailand', 'TH', 'asia-oceania', 'span-h3', ['#A51931', '#2D2A4A']],
  ['فيتنام', 'Vietnam', 'VN', 'asia-oceania', 'solid', ['#DA251D'], 'star', '#FFFF00'],
  ['اندونيسيا', 'Indonesia', 'ID', 'asia-oceania', 'h2', ['#FF0000', '#FFFFFF']],
  ['ماليزيا', 'Malaysia', 'MY', 'asia-oceania', 'canton-h', ['#CC0001', '#FFFFFF', '#010066'], 'crescent', '#FFCC00'],
  ['الفلبين', 'Philippines', 'PH', 'asia-oceania', 'tri-h2', ['#0038A8', '#CE1126', '#FFFFFF'], 'sun', '#FCD116'],
  ['كوريا الشمالية', 'North Korea', 'KP', 'asia-oceania', 'span-h3', ['#024FA2', '#ED1C27'], 'circle', '#FFFFFF'],
  ['سنغافورة', 'Singapore', 'SG', 'asia-oceania', 'h2', ['#EF3340', '#FFFFFF'], 'crescent', '#FFFFFF'],
  ['باكستان', 'Pakistan', 'PK', 'asia-oceania', 'v2', ['#FFFFFF', '#01411C'], 'crescent', '#FFFFFF'],
  ['افغانستان', 'Afghanistan', 'AF', 'asia-oceania', 'v3', ['#000000', '#BF0000', '#009900'], 'crest', '#FFFFFF'],
  ['بنغلاديش', 'Bangladesh', 'BD', 'asia-oceania', 'solid', ['#006A4E'], 'circle', '#F42A41'],
  ['سريلانكا', 'Sri Lanka', 'LK', 'asia-oceania', 'solid', ['#8D153A'], 'crest', '#FFBE29'],
  ['نيبال', 'Nepal', 'NP', 'asia-oceania', 'solid', ['#DC143C'], 'sun', '#FFFFFF'],
  ['تايوان', 'Chinese Taipei', 'TW', 'asia-oceania', 'canton-h', ['#FE0000', '#FE0000', '#000095'], 'sun', '#FFFFFF'],
  ['هونغ كونغ', 'Hong Kong', 'HK', 'asia-oceania', 'solid', ['#DE2910'], 'crest', '#FFFFFF'],
  ['ميانمار', 'Myanmar', 'MM', 'asia-oceania', 'h3', ['#FECB00', '#34B233', '#EA2839'], 'star', '#FFFFFF'],
  ['كمبوديا', 'Cambodia', 'KH', 'asia-oceania', 'span-h3', ['#032EA1', '#E00025'], 'crest', '#FFFFFF'],
  ['لاوس', 'Laos', 'LA', 'asia-oceania', 'span-h3', ['#CE1126', '#002868'], 'circle', '#FFFFFF'],
  ['منغوليا', 'Mongolia', 'MN', 'asia-oceania', 'v3', ['#DA2032', '#0066B3', '#DA2032'], 'sun', '#FFD900'],
  ['طاجيكستان', 'Tajikistan', 'TJ', 'asia-oceania', 'h3', ['#CC0000', '#FFFFFF', '#006600'], 'crest', '#F8C300'],
  ['تركمانستان', 'Turkmenistan', 'TM', 'asia-oceania', 'solid', ['#00843D'], 'crescent', '#FFFFFF'],
  ['قيرغيزستان', 'Kyrgyzstan', 'KG', 'asia-oceania', 'solid', ['#E8112D'], 'sun', '#FFEF00'],
  ['بروناي', 'Brunei', 'BN', 'asia-oceania', 'diag', ['#F7E017', '#FFFFFF', '#000000'], 'crest', '#CF1126'],
  ['تيمور الشرقية', 'Timor-Leste', 'TL', 'asia-oceania', 'tri-h2', ['#DC241F', '#DC241F', '#000000'], 'star', '#FFFFFF'],
  ['جزر المالديف', 'Maldives', 'MV', 'asia-oceania', 'solid', ['#D21034'], 'crescent', '#FFFFFF'],
  ['بوتان', 'Bhutan', 'BT', 'asia-oceania', 'diag', ['#FFCC33', '#FF4E12']],
  ['فيجي', 'Fiji', 'FJ', 'asia-oceania', 'canton-h', ['#68BFE5', '#68BFE5', '#012169'], 'crest', '#FFFFFF'],
  ['بابوا غينيا الجديدة', 'Papua New Guinea', 'PG', 'asia-oceania', 'diag', ['#CE1126', '#000000'], 'stars', '#FFFFFF'],
  ['تاهيتي', 'Tahiti', 'PF', 'asia-oceania', 'span-h3', ['#CE1126', '#FFFFFF'], 'crest', '#FACC15'],
  ['كاليدونيا الجديدة', 'New Caledonia', 'NC', 'asia-oceania', 'h3', ['#0035AD', '#ED4135', '#009543'], 'sun', '#FAE600'],
  ['ساموا', 'Samoa', 'WS', 'asia-oceania', 'canton-h', ['#CE1126', '#CE1126', '#002B7F'], 'stars', '#FFFFFF'],
  ['تونغا', 'Tonga', 'TO', 'asia-oceania', 'canton-h', ['#C10000', '#C10000', '#FFFFFF'], 'cross-sm', '#C10000'],
  ['فانواتو', 'Vanuatu', 'VU', 'asia-oceania', 'tri-h2', ['#D21034', '#009543', '#000000'], 'crest', '#FDCE12'],
  ['جزر سليمان', 'Solomon Islands', 'SB', 'asia-oceania', 'diag', ['#0051BA', '#215B33', '#FCD116'], 'stars', '#FFFFFF'],
];

export const NATIONALITY_CATALOG: NationalityInfo[] = RAW_NATIONS.map(
  ([name, nameEn, code, region, layout, colors, emblem, emblemColor]) => ({
    name,
    nameEn,
    code,
    region,
    layout,
    colors,
    emblem,
    emblemColor,
  })
);

export const NATIONALITY_SUGGESTIONS: string[] = NATIONALITY_CATALOG.map(
  (n) => n.name
);

function normalizeNationKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[-_.'"]/g, ' ')
    .replace(/\s+/g, ' ');
}

const NATION_MAP = new Map<string, NationalityInfo>();
for (const entry of NATIONALITY_CATALOG) {
  NATION_MAP.set(normalizeNationKey(entry.name), entry);
  NATION_MAP.set(normalizeNationKey(entry.nameEn), entry);
  NATION_MAP.set(entry.code.toLowerCase(), entry);
}

const NATION_ALIASES: Record<string, string> = {
  usa: 'الولايات المتحدة',
  'u.s.a.': 'الولايات المتحدة',
  america: 'الولايات المتحدة',
  امريكا: 'الولايات المتحدة',
  uk: 'المملكة المتحدة',
  britain: 'المملكة المتحدة',
  بريطانيا: 'المملكة المتحدة',
  holland: 'هولندا',
  czechia: 'التشيك',
  'جمهورية التشيك': 'التشيك',
  'cote divoire': 'كوت ديفوار',
  "cote d'ivoire": 'كوت ديفوار',
  ساحل_العاج: 'كوت ديفوار',
  'ساحل العاج': 'كوت ديفوار',
  korea: 'كوريا الجنوبية',
  'republic of korea': 'كوريا الجنوبية',
  turkiye: 'تركيا',
  bosnia: 'البوسنة والهرسك',
  البوسنة: 'البوسنة والهرسك',
  الامارات_العربية_المتحدة: 'الامارات',
  'الامارات العربية المتحدة': 'الامارات',
  السعوديه: 'السعودية',
  المصريه: 'مصر',
  مصري: 'مصر',
  سعودي: 'السعودية',
  مغربي: 'المغرب',
  جزائري: 'الجزائر',
  تونسي: 'تونس',
  عراقي: 'العراق',
  اردني: 'الاردن',
  قطري: 'قطر',
  اماراتي: 'الامارات',
  فرنسي: 'فرنسا',
  برازيلي: 'البرازيل',
  ارجنتيني: 'الارجنتين',
  اسپاني: 'اسبانيا',
  اسباني: 'اسبانيا',
  انجليزي: 'انجلترا',
  الماني: 'المانيا',
  ايطالي: 'ايطاليا',
  برتغالي: 'البرتغال',
  هولندي: 'هولندا',
  بلجيكي: 'بلجيكا',
};

export function getNationalityInfo(value?: string | null): NationalityInfo | null {
  if (!value) return null;
  const key = normalizeNationKey(value);
  if (!key) return null;
  const alias = NATION_ALIASES[key];
  return NATION_MAP.get(alias ? normalizeNationKey(alias) : key) ?? null;
}
