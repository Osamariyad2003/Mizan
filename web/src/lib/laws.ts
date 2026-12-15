import type { IndexedSource } from "@/lib/api";
import creditsJson from "@/lib/unsplash-credits.json";

export interface ThematicSection {
  slug: string;
  shortLabel: string;
  title: string;
  subtitle: string;
  description: string;
  accent: string;
  badgeText: string;
  scope: "national" | "international";
  aliases: string[];
  defaultFramework: "jordan" | "international";
  domains: string[];
  keywords: string[];
  sampleQuestions: string[];
}

export const JURISDICTION_LABELS: Record<string, string> = {
  jordan: "تشريع أردني",
  international: "قانون دولي / معاهدة",
};

export const TYPE_LABELS: Record<string, string> = {
  constitution: "دستور",
  statute: "قانون",
  regulation: "نظام",
  treaty: "معاهدة دولية",
  charter: "ميثاق دولي",
  declaration: "إعلان دولي",
  model_law: "قانون نموذجي",
};

export const BINDING_LABELS: Record<string, string> = {
  national_statute: "ملزم وطنياً",
  binding_treaty: "ملزم للدول الأطراف",
  model_law: "نموذجي استرشادي",
  soft_law: "غير ملزم / إعلاني",
};

export const THEMATIC_SECTIONS: ThematicSection[] = [
  // ---- National / Normal Topical Sections ----
  {
    slug: "health",
    shortLabel: "صحة",
    title: "الصحة العامة والتنظيم الصحي",
    subtitle: "قانون الصحة العامة الأردني",
    description:
      "يغطي التشريعات الوطنية الناظمة للصحة العامة ومراقبة الأمراض والأغذية والمنشآت الطبية والصحية.",
    accent: "from-emerald-900/50 to-teal-950/60 border-emerald-700/40",
    badgeText: "تشريع وطني",
    scope: "national",
    aliases: ["public-health", "medical", "medical-law", "صحه", "الصحة", "طبي", "دواء"],
    defaultFramework: "jordan",
    domains: ["health"],
    keywords: ["قانون-الصحة-العامة"],
    sampleQuestions: [
      "ما هي التزامات المنشآت والمواطنين في مكافحة الأمراض السارية وفق قانون الصحة العامة؟",
      "ما صلاحيات وزارة الصحة في الرقابة على الأغذية والمياه والمنشآت الصحية؟",
    ],
  },
  {
    slug: "family",
    shortLabel: "طلاق",
    title: "الطلاق والأحوال الشخصية والأسرة",
    subtitle: "قانون الأحوال الشخصية وقانون التنفيذ الشرعي",
    description:
      "يضم أحكام الزواج والمهر والطلاق والخلع والتفريق للشقاق والنزاع والنفقة والحضانة والميراث والتنفيذ الشرعي.",
    accent: "from-rose-900/40 to-stone-900/70 border-rose-700/40",
    badgeText: "أحوال شخصية",
    scope: "national",
    aliases: ["divorce", "personal-status", "custody", "marriage", "الطلاق", "اسرة", "أسرة", "احوال", "أحوال-شخصية"],
    defaultFramework: "jordan",
    domains: ["family"],
    keywords: ["الأحوال-الشخصية", "التنفيذ-الشرعي"],
    sampleQuestions: [
      "ما شروط المخالعة القضائية والتفريق للشقاق والنزاع في قانون الأحوال الشخصية الأردني؟",
      "كيف تُقدّر نفقة الزوجة والأولاد وتُنفذ أحكام الحضانة والمشاهدة؟",
    ],
  },
  {
    slug: "labour",
    shortLabel: "عمل",
    title: "العمل والعمال",
    subtitle: "قانون العمل الأردني",
    description:
      "يغطي عقود العمل الفردية والجماعية والأجور والإجازات السنوية والمرضية والفصل التعسفي وإصابات العمل.",
    accent: "from-amber-900/40 to-stone-900/70 border-amber-700/40",
    badgeText: "تشريع عمالي",
    scope: "national",
    aliases: ["labor", "work", "employment", "workers", "العمل", "عمال", "وظيفة"],
    defaultFramework: "jordan",
    domains: ["labour"],
    keywords: ["قانون-العمل"],
    sampleQuestions: [
      "ما تعويض الفصل التعسفي وحقوق العامل عند إنهاء العقد غير محدد المدة في قانون العمل الأردني؟",
      "ما شروط ساعات العمل والإجازات السنوية والمرضية في قانون العمل؟",
    ],
  },
  {
    slug: "commerce",
    shortLabel: "تجارة",
    title: "التجارة والشركات وحماية المستهلك",
    subtitle: "قانون التجارة، الشركات، وحماية المستهلك",
    description:
      "يشمل المعاملات التجارية والأوراق التجارية وتأسيس الشركات بأنواعها وحقوق المستهلك والتزامات المزود.",
    accent: "from-sky-900/45 to-stone-900/70 border-sky-700/40",
    badgeText: "تجاري وشركات",
    scope: "national",
    aliases: ["trade", "business", "company", "companies", "consumer", "التجارة", "شركات", "مستهلك"],
    defaultFramework: "jordan",
    domains: ["commerce"],
    keywords: ["قانون_التجارة", "قانون-الشركات", "حماية-المستهلك"],
    sampleQuestions: [
      "ما حقوق المستهلك والتزامات المزود بالضمان وخدمات ما بعد البيع وفق قانون حماية المستهلك؟",
      "ما شروط تأسيس الشركة ذات المسؤولية المحدودة ومسؤولية الشركاء في قانون الشركات؟",
    ],
  },
  {
    slug: "sports",
    shortLabel: "رياضة",
    title: "الرياضة والاتحادات واللجنة الأولمبية",
    subtitle: "قانون اللجنة الأولمبية ونظام الاتحادات الرياضية",
    description:
      "ينظم اللجنة الأولمبية الأردنية وتشكيل الاتحادات الرياضية والأندية والحوكمة وحل النزاعات الرياضية.",
    accent: "from-lime-900/40 to-stone-900/70 border-lime-700/40",
    badgeText: "تشريع رياضي",
    scope: "national",
    aliases: ["sport", "olympic", "athletics", "الرياضة", "رياضه", "اتحادات", "أولمبية"],
    defaultFramework: "jordan",
    domains: ["sports"],
    keywords: ["الرياضية", "الأولمبية", "الاولمبية", "sports"],
    sampleQuestions: [
      "ما صلاحيات اللجنة الأولمبية الأردنية وعلاقتها بالاتحادات الرياضية وفق قانون اللجنة الأولمبية؟",
      "كيف تُشكّل الاتحادات الرياضية وما اختصاصات هيئاتها العامة في نظام الاتحادات الرياضية؟",
    ],
  },
  {
    slug: "cyber-data",
    shortLabel: "بيانات ورقمي",
    title: "حماية البيانات والأصول الرقمية",
    subtitle: "قانون حماية البيانات الشخصية وتنظيم الأصول الافتراضية",
    description:
      "يختص بخصوصية البيانات الشخصية ومعالجتها وموافقة صاحب البيانات وتنظيم التعامل بالأصول الافتراضية.",
    accent: "from-cyan-900/45 to-stone-900/75 border-cyan-700/40",
    badgeText: "بيانات ورقمي",
    scope: "national",
    aliases: ["cyber", "privacy", "data", "digital", "crypto", "virtual-assets", "بيانات", "البيانات", "رقمي", "سيبراني", "تقنية", "أصول-افتراضية"],
    defaultFramework: "jordan",
    domains: ["cyber-data"],
    keywords: ["البيانات-الشخصية", "الأصول-الافتراضية"],
    sampleQuestions: [
      "ما شروط معالجة البيانات الشخصية وحقوق الشخص المعني في قانون حماية البيانات الشخصية 2023؟",
      "ما الضوابط النظامية لتقديم خدمات الأصول الافتراضية وترخيصها؟",
    ],
  },
  {
    slug: "finance-banking",
    shortLabel: "بنوك ومالية",
    title: "البنوك والمصارف والتمويل والودائع",
    subtitle: "البنوك، التأجير التمويلي، ضمان الودائع، الصرافة، والودائع المجمدة",
    description:
      "يضم التشريعات المصرفية والتمويلية وأحكام ترخيص البنوك وشركات الصرافة والتأجير التمويلي وحماية الودائع.",
    accent: "from-teal-900/45 to-stone-900/75 border-teal-700/40",
    badgeText: "مالي ومصرفي",
    scope: "national",
    aliases: ["finance", "banking", "tax", "tax-finance", "leasing", "bank", "بنوك", "مالية", "ماليه", "ضرائب", "صرافة", "تمويل", "ودائع"],
    defaultFramework: "jordan",
    domains: ["tax-finance"],
    keywords: ["البنوك", "التأجير-التمويلي", "ضمان-الودائع", "الصرافة", "الودائع-المجمدة", "تملك-الحكومة"],
    sampleQuestions: [
      "ما حدود تغطية الودائع لدى مؤسسة ضمان الودائع في حال تصفية بنك؟",
      "ما التزامات المؤجر والمستأجر في عقد التأجير التمويلي وفق القانون الأردني؟",
    ],
  },
  {
    slug: "anticorruption",
    shortLabel: "غسل أموال",
    title: "مكافحة غسل الأموال والامتثال المالي",
    subtitle: "قانون مكافحة غسل الأموال وتمويل الإرهاب الأردني",
    description:
      "يعالج جرائم غسل الأموال، العناية الواجبة تجاه العملاء، الإبلاغ عن العمليات المشبوهة، وتجميد المتحصلات.",
    accent: "from-slate-800/70 to-stone-900/80 border-slate-600/40",
    badgeText: "امتثال وطني",
    scope: "national",
    aliases: ["aml", "integrity", "money-laundering", "نزاهة", "فساد", "غسل-أموال", "غسل-اموال"],
    defaultFramework: "jordan",
    domains: ["anticorruption"],
    keywords: ["غسل-الأموال"],
    sampleQuestions: [
      "ما واجبات البنوك والمؤسسات المالية في الإبلاغ عن العمليات المشبوهة بموجب قانون مكافحة غسل الأموال؟",
      "ما حالات مصادرة أو حجز المتحصلات غير المشروعة في القانون الأردني؟",
    ],
  },
  {
    slug: "environment",
    shortLabel: "بيئة ومياه",
    title: "البيئة والموارد المائية",
    subtitle: "قانون حماية البيئة الأردني واستراتيجية المياه الوطنية",
    description:
      "يشمل تقييم الأثر البيئي، مكافحة التلوث وإدارة النفايات الخطرة، وحوكمة الموارد المائية في المملكة.",
    accent: "from-green-900/45 to-stone-900/75 border-green-700/40",
    badgeText: "بيئة ومياه",
    scope: "national",
    aliases: ["env", "water", "green", "بيئة", "بيئه", "البيئة", "مياه", "طاقة"],
    defaultFramework: "jordan",
    domains: ["environment"],
    keywords: ["حماية-البيئة", "water-strategy"],
    sampleQuestions: [
      "ما صلاحيات وزارة البيئة والعقوبات المفروضة على التلوث في قانون حماية البيئة الأردني؟",
      "ما محاور الحوكمة وإدارة المصادر في استراتيجية المياه الوطنية؟",
    ],
  },
  {
    slug: "traffic-insurance",
    shortLabel: "سير وتأمين",
    title: "التأمين الإلزامي والمركبات",
    subtitle: "نظام التأمين الإلزامي للمركبات والمسؤولية عن الحوادث",
    description:
      "يعالج تغطية حوادث المركبات، حدود مسؤولية شركات التأمين عن الوفاة والأضرار الجسدية والمادية، وحق الرجوع.",
    accent: "from-blue-950/50 to-stone-900/75 border-blue-800/40",
    badgeText: "تأمين وحوادث",
    scope: "national",
    aliases: ["traffic", "insurance", "motor", "accidents", "سير", "تأمين", "مركبات", "حوادث"],
    defaultFramework: "jordan",
    domains: ["traffic-insurance"],
    keywords: ["التأمين-الإلزامي"],
    sampleQuestions: [
      "ما حدود تعويض المتضررين من حوادث المركبات في نظام التأمين الإلزامي للمركبات؟",
      "متى يحق لشركة التأمين الرجوع على المؤمّن له أو السائق بعد دفع التعويض؟",
    ],
  },
  {
    slug: "civil",
    shortLabel: "مدني وعقار",
    title: "المدني والعقار والتنفيذ والبينات",
    subtitle: "القانون المدني والملكية العقارية والبينات والتنفيذ",
    description:
      "يجمع القواعد المدنية العامة في الالتزامات والعقود والضمان والملكية العقارية والإثبات وتنفيذ الأحكام القضائية.",
    accent: "from-stone-800/70 to-stone-900/80 border-stone-600/40",
    badgeText: "مدني وعقاري",
    scope: "national",
    aliases: ["real-estate", "property", "contract", "evidence", "enforcement", "مدني", "عقار", "ملكية", "بينات", "تنفيذ"],
    defaultFramework: "jordan",
    domains: ["civil"],
    keywords: ["القانون-المدني", "الملكية-العقارية", "البينات", "التنفيذ-2007"],
    sampleQuestions: [
      "متى يقع التعويض عن الفعل الضار وما مدة التقادم في القانون المدني الأردني؟",
      "ما إجراءات الحجز والتنفيذ على أموال المدين بموجب قانون التنفيذ؟",
    ],
  },
  {
    slug: "criminal",
    shortLabel: "جنائي",
    title: "العقوبات والعدالة الجنائية",
    subtitle: "قانون العقوبات وأصول المحاكمات الجزائية الأردني",
    description:
      "يضم قانون العقوبات الأردني وقانون أصول المحاكمات الجزائية وإجراءات التحقيق والتوقيف والطعن.",
    accent: "from-orange-950/45 to-stone-900/75 border-orange-800/40",
    badgeText: "جزائي وطني",
    scope: "national",
    aliases: ["penal", "crime", "criminal-law", "جنائي", "جزائي", "عقوبات"],
    defaultFramework: "jordan",
    domains: ["criminal"],
    keywords: ["قانون-العقوبات", "المحاكمات-الجزائية"],
    sampleQuestions: [
      "ما أركان الجريمة وعقوبة الشروع في قانون العقوبات الأردني؟",
      "ما مدد التوقيف وضمانات المشتكى عليه في قانون أصول المحاكمات الجزائية؟",
    ],
  },
  {
    slug: "constitutional",
    shortLabel: "دستور وقضاء",
    title: "الدستور وتنظيم القضاء",
    subtitle: "الدستور الأردني وتعديلاته وقانون تشكيل المحاكم النظامية",
    description:
      "يغطي الحقوق والواجبات الدستورية، السلطات الثلاث، ودرجات التقاضي واختصاص المحاكم النظامية.",
    accent: "from-yellow-900/35 to-stone-900/75 border-yellow-700/35",
    badgeText: "دستوري",
    scope: "national",
    aliases: ["constitution", "courts", "judicial", "دستور", "الدستور", "قضاء", "محاكم"],
    defaultFramework: "jordan",
    domains: ["constitutional"],
    keywords: ["الدستور", "تشكيل-المحاكم"],
    sampleQuestions: [
      "ما شروط إصدار القوانين المؤقتة في الدستور الأردني وفق تعديلات 2022؟",
      "كيف يتوزع الاختصاص بين محاكم الصلح والبداية والاستئناف في قانون تشكيل المحاكم؟",
    ],
  },

  // ---- Separate International Laws Bar ----
  {
    slug: "international",
    shortLabel: "القانون الدولي العام",
    title: "القانون الدولي العام والمعاهدات والبحار",
    subtitle: "ميثاق الأمم المتحدة، فيينا للمعاهدات والدبلوماسية والقنصلية، وUNCLOS",
    description:
      "يضم المعاهدات التأسيسية للقانون الدولي العام، قواعد تفسير المعاهدات وإنهائها، الحصانات الدبلوماسية والقنصلية، وقانون البحار.",
    accent: "from-indigo-900/40 to-stone-900/75 border-indigo-700/40",
    badgeText: "قانون دولي",
    scope: "international",
    aliases: ["intl", "treaties", "un", "diplomatic", "sea", "دولي", "معاهدات", "قانون-دولي"],
    defaultFramework: "international",
    domains: ["international"],
    keywords: ["un-charter", "vienna-convention", "unclos"],
    sampleQuestions: [
      "متى يجوز إبطال المعاهدة أو إنهاؤها للتغيير الجوهري في الظروف وفق اتفاقية فيينا 1969؟",
      "ما نطاق الحصانة الدبلوماسية والقنصلية وفق اتفاقيتي فيينا 1961 و1963؟",
    ],
  },
  {
    slug: "intl-human-rights",
    shortLabel: "حقوق الإنسان الدولية",
    title: "الاتفاقيات الدولية لحقوق الإنسان والأسرة",
    subtitle: "UDHR, ICCPR, ICESCR, CEDAW، مناهضة التعذيب، ولاهاي للأطفال",
    description:
      "يختص بالمواثيق الدولية لحقوق الإنسان المدنية والسياسية والاقتصادية والاجتماعية وحقوق المرأة والطفل ومناهضة التعذيب.",
    accent: "from-indigo-950/50 to-stone-900/75 border-indigo-700/40",
    badgeText: "معاهدات دولية",
    scope: "international",
    aliases: ["human-rights", "cedaw", "iccpr", "icescr", "rights", "حقوق-الإنسان"],
    defaultFramework: "international",
    domains: ["human_rights"],
    keywords: ["udhr", "iccpr", "icescr", "cedaw", "torture", "child-abduction"],
    sampleQuestions: [
      "ما الالتزامات المفروضة على الدول الأطراف بموجب اتفاقية مناهضة التعذيب (CAT)؟",
      "ما آلية استرداد الطفل المنقول بصورة غير مشروعة بموجب اتفاقية لاهاي لعام 1980؟",
    ],
  },
  {
    slug: "intl-trade",
    shortLabel: "التجارة والتحكيم الدولي",
    title: "التجارة الدولية والتحكيم والتجارة الإلكترونية",
    subtitle: "اتفاقية فيينا CISG، اتفاقية نيويورك 1958، وقوانين الأونسيترال النموذجية",
    description:
      "ينظم عقود البيع الدولي للبضائع، الاعتراف بأحكام التحكيم الأجنبية وتنفيذها، والتجارة الإلكترونية عابرة الحدود.",
    accent: "from-sky-950/50 to-stone-900/75 border-sky-700/40",
    badgeText: "تحكيم وتجارة دولية",
    scope: "international",
    aliases: ["cisg", "arbitration", "new-york", "uncitral", "ecommerce-intl", "تحكيم-دولي"],
    defaultFramework: "international",
    domains: ["international_trade", "international_arbitration"],
    keywords: ["cisg", "new-york-convention", "uncitral"],
    sampleQuestions: [
      "ما أسباب رفض الاعتراف بحكم التحكيم الأجنبي وتنفيذه بموجب اتفاقية نيويورك 1958؟",
      "ما معايير الفسخ للمخالفة الجوهرية للعقد بموجب اتفاقية فيينا للبيع الدولي (CISG)؟",
    ],
  },
  {
    slug: "ip-rights",
    shortLabel: "الملكية الفكرية الدولية",
    title: "الملكية الفكرية وحق المؤلف وبراءات الاختراع (دولياً)",
    subtitle: "اتفاقية تريبس (TRIPS)، اتفاقية برن، واتفاقية باريس",
    description:
      "يتناول الحماية الدولية لحق المؤلف والمصنفات الأدبية والفنية والعلامات التجارية وبراءات الاختراع وإنفاذها.",
    accent: "from-violet-900/45 to-stone-900/75 border-violet-700/40",
    badgeText: "ملكية فكرية دولية",
    scope: "international",
    aliases: ["ip", "ip-media", "copyright", "trademark", "patent", "wipo", "trips", "ملكية-فكرية", "مؤلف", "براءات"],
    defaultFramework: "international",
    domains: ["ip-media"],
    keywords: ["trips", "berne", "paris-convention"],
    sampleQuestions: [
      "ما الحد الأدنى لمدة حماية حق المؤلف والمصنفات المشمولة وفق اتفاقية برن واتفاقية TRIPS؟",
      "كيف تُنظّم أولوية تسجيل العلامات التجارية وبراءات الاختراع بموجب اتفاقية باريس؟",
    ],
  },
  {
    slug: "intl-global",
    shortLabel: "المناخ والفساد والعدالة دولياً",
    title: "المعاهدات الدولية للمناخ والفساد والصحة والجنائية الدولية",
    subtitle: "اتفاقية باريس للمناخ، UNFCCC، UNCAC، WHO FCTC، ونظام روما الأساسي",
    description:
      "يجمع الاتفاقيات الدولية في مكافحة الفساد، تغير المناخ، مكافحة التبغ، والعدالة الجنائية الدولية أمام المحكمة الجنائية الدولية.",
    accent: "from-amber-950/50 to-stone-900/75 border-amber-700/40",
    badgeText: "اتفاقيات متخصصة",
    scope: "international",
    aliases: ["uncac", "paris-climate", "rome-statute", "fctc", "intl-criminal", "مكافحة-الفساد-دوليا", "مناخ-دولي"],
    defaultFramework: "international",
    domains: ["intl_global", "international_criminal"],
    keywords: ["uncac", "paris-agreement", "unfccc", "who-fctc", "rome-statute"],
    sampleQuestions: [
      "ما الالتزامات الأساسية للدول الأطراف بشأن المساهمات المحددة وطنياً في اتفاقية باريس للمناخ؟",
      "ما آليات التعاون الدولي واسترداد الموجودات في اتفاقية الأمم المتحدة لمكافحة الفساد (UNCAC)؟",
    ],
  },
];

export const NATIONAL_SECTIONS = THEMATIC_SECTIONS.filter(
  (s) => s.scope === "national",
);

export const INTERNATIONAL_SECTIONS = THEMATIC_SECTIONS.filter(
  (s) => s.scope === "international",
);

export interface ImageCredit {
  photographer: string;
  username: string;
  photoUrl: string;
  alt: string;
}

const IMAGE_CREDITS = creditsJson as Record<string, ImageCredit>;

const SECTION_IMAGE_ALIAS: Record<string, string> = {
  "intl-human-rights": "family",
  "intl-trade": "commerce",
  "intl-global": "anticorruption",
};

export function getSectionImage(slug: string): string {
  const clean = resolveSection(slug)?.slug || slug;
  const imgSlug = SECTION_IMAGE_ALIAS[clean] || clean;
  return `/images/${imgSlug}.jpg`;
}

export function getImageCredit(slug: string): ImageCredit | undefined {
  const clean = resolveSection(slug)?.slug || slug;
  const imgSlug = SECTION_IMAGE_ALIAS[clean] || clean;
  return IMAGE_CREDITS[imgSlug];
}

function normalizeToken(value: string): string {
  return decodeURIComponent(value || "")
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, "")
    .replace(/^(?:sections?|قسم)[-_/:\s]*/i, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[\s_]+/g, "-");
}

export function resolveSection(raw: string): ThematicSection | undefined {
  const norm = normalizeToken(raw);
  if (!norm) return undefined;
  return THEMATIC_SECTIONS.find((sec) => {
    if (normalizeToken(sec.slug) === norm) return true;
    if (normalizeToken(sec.shortLabel) === norm) return true;
    return sec.aliases.some((alias) => normalizeToken(alias) === norm);
  });
}

export function getSectionBySlug(slug: string): ThematicSection | undefined {
  return resolveSection(slug);
}

export function findMatchingSections(
  query: string,
  list: ThematicSection[] = THEMATIC_SECTIONS,
): ThematicSection[] {
  const q = normalizeToken(query);
  if (!q) return list;
  return list.filter((sec) => {
    const haystack = [
      sec.slug,
      sec.shortLabel,
      sec.title,
      sec.subtitle,
      sec.description,
      ...sec.aliases,
    ]
      .map(normalizeToken)
      .join(" ");
    return haystack.includes(q);
  });
}

export function sourceMatchesSection(section: ThematicSection, item: IndexedSource): boolean {
  if (section.scope === "national" && item.jurisdiction === "international") {
    return false;
  }
  if (section.scope === "international" && item.jurisdiction !== "international") {
    return false;
  }
  const hay = `${item.source} ${item.title} ${item.domain || ""}`.toLowerCase();
  if (item.domain && section.domains.includes(item.domain.toLowerCase())) {
    return true;
  }
  return section.keywords.some((kw) => hay.includes(kw.toLowerCase()));
}

export function filterSourcesForSection(
  section: ThematicSection,
  sources: IndexedSource[],
): IndexedSource[] {
  return sources.filter((item) => sourceMatchesSection(section, item));
}

export function getPrimarySectionForSource(item: IndexedSource): ThematicSection {
  if (item.domain) {
    const byDomain = THEMATIC_SECTIONS.find((s) => s.domains.includes(item.domain!.toLowerCase()));
    if (byDomain) return byDomain;
  }
  const matched = THEMATIC_SECTIONS.find((s) => sourceMatchesSection(s, item));
  return matched || THEMATIC_SECTIONS[THEMATIC_SECTIONS.length - 1];
}

export function groupBySection(sources: IndexedSource[]) {
  const buckets = new Map<string, IndexedSource[]>();
  for (const sec of THEMATIC_SECTIONS) {
    buckets.set(sec.slug, []);
  }
  for (const item of sources) {
    const primary = getPrimarySectionForSource(item);
    buckets.get(primary.slug)?.push(item);
  }
  return THEMATIC_SECTIONS.map((sec) => ({
    ...sec,
    items: buckets.get(sec.slug) || [],
    allMatchingItems: filterSourcesForSection(sec, sources),
  })).filter((group) => group.items.length > 0 || group.allMatchingItems.length > 0);
}
