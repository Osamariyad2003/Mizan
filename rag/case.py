"""Case analysis: a narrative in, applicable provisions and consequences out.

The question-answering path assumes the user already knows the legal question.
Someone with an actual problem does not: they have a story. "I worked for two
years, they dismissed me without notice, and they still owe me two months" is
three legal issues in one sentence, each answered by a different article -- and
a single retrieval against the whole paragraph finds none of them well, because
the embedding averages three topics into one vector.

So this module splits the work:

1. ``intake`` turns the narrative into structured facts and an explicit list of
   issues, each with retrieval queries phrased in the corpus's own vocabulary
   (the laws say ``البينات``, users say ``وسائل الإثبات``).
2. ``analyse_issue`` retrieves per issue, restricted to the statutes that govern
   that domain, and asks the model what the provisions mean *for these facts*.
3. ``analyse_case`` assembles the issues into one position, and -- the part that
   keeps this honest -- names the facts still missing and the laws the case
   touches that are not in the index at all.

Two deliberate refusals to be impressive: an issue whose retrieval comes back
thin is reported as having no basis in the indexed laws rather than answered
from the model's own memory of Jordanian law, and the corpus gaps are printed
with the analysis instead of being left for the reader to discover. A confident
paragraph about a law this index does not contain is the one failure mode that
would make the feature worse than useless.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field, asdict
from typing import Any, Callable, Iterator, Sequence

from .config import Config, DEFAULT_CONFIG
from .generate import format_context, parse_citations
from .llm import Backend, get_backend
from .retriever import Chunk, RetrievedChunk

# --------------------------------------------------------------------------
# Domains: which statutes govern what, and what a case of that kind needs
# --------------------------------------------------------------------------


@dataclass(frozen=True)
class Domain:
    """One area of law: the files that govern it and the shape of such a case.

    ``sources`` are matched as substrings against a chunk's path, so they follow
    the document filenames. ``jurisdictions`` optionally match ``chunk.metadata["jurisdiction"]``.
    ``absent`` lists the laws that cases of this kind routinely turn on but which
    are *not* in this corpus -- stated up front, because an answer that silently
    omits an unindexed governing regime is misleading even when every cited
    article is correct.
    """

    key: str
    label: str
    sources: tuple[str, ...]
    facts_needed: tuple[str, ...] = ()
    documents: tuple[str, ...] = ()
    absent: tuple[str, ...] = ()
    jurisdictions: tuple[str, ...] = ()


DOMAINS: dict[str, Domain] = {
    "labour": Domain(
        key="labour",
        label="عمل وعمال",
        sources=("قانون-العمل", "القانون-المدني"),
        facts_needed=(
            "تاريخ بدء العمل وتاريخ انتهائه",
            "الأجر الشهري الأخير وطريقة احتسابه",
            "هل كان العقد مكتوباً ومحدد المدة أم غير محدد",
            "سبب إنهاء الخدمة كما أُبلغ به العامل، وهل وُجّه إنذار",
            "عدد أيام الإجازات غير المستعملة",
        ),
        documents=(
            "عقد العمل وأي ملاحق له",
            "كشف الرواتب أو حوالات بنكية تثبت الأجر",
            "إشعار إنهاء الخدمة أو الاستقالة",
            "شهادة الضمان الاجتماعي بمدة الاشتراك",
        ),
        absent=("قانون الضمان الاجتماعي", "التعليمات التنفيذية لوزارة العمل"),
    ),
    "debt": Domain(
        key="debt",
        label="تنفيذ ومديونية",
        sources=("قانون-التنفيذ", "القانون-المدني", "قانون_التجارة", "قانون-البينات"),
        facts_needed=(
            "مصدر الدين: عقد، شيك، سند، أم حكم قضائي",
            "مبلغ الدين وتاريخ استحقاقه",
            "هل هناك كفيل أو ضمانة",
            "ما تم من إجراءات تنفيذية حتى الآن",
            "هل المدين موظف أو له راتب يمكن حجزه",
        ),
        documents=(
            "السند أو الشيك أو العقد محل المطالبة",
            "إشعارات الإنذار والتبليغ",
            "قرارات دائرة التنفيذ إن وُجدت",
        ),
        absent=("قانون أصول المحاكمات المدنية", "قانون الإعسار"),
    ),
    "property": Domain(
        key="property",
        label="ملكية عقارية",
        sources=("قانون-الملكية-العقارية", "القانون-المدني"),
        facts_needed=(
            "وصف العقار: حوض، قطعة، رقم التسجيل",
            "سند التسجيل ونوع الملكية: مفرزة أم حصة شائعة",
            "تاريخ الشراء أو الانتقال وطريقته",
            "هل هناك إشارة حجز أو رهن على العقار",
            "هل العقار مبنيٌ عليه، وهل هو شقة في بناء مشترك",
        ),
        documents=(
            "سند التسجيل (الكوشان)",
            "مخطط الموقع ومخطط الأراضي",
            "عقد البيع أو الوكالة",
        ),
        absent=("قانون المالكين والمستأجرين", "قانون تنظيم المدن والقرى"),
    ),
    "criminal": Domain(
        key="criminal",
        label="جزائي",
        sources=("قانون-العقوبات", "قانون-أصول-المحاكمات-الجزائية", "قانون-البينات"),
        facts_needed=(
            "الفعل المنسوب ومكانه وتاريخه",
            "صفة الشخص: مشتكٍ، مشتكى عليه، ظنين، متهم",
            "هل جرى التوقيف، ومتى، وبقرار من",
            "هل حضر محامٍ عند التحقيق",
            "ما الأدلة المتوفرة: شهود، مستندات، تقارير",
        ),
        documents=(
            "محضر الشكوى وأقوال الأطراف",
            "قرار التوقيف أو الإفراج",
            "التقارير الفنية أو الطبية",
        ),
        absent=("قانون الأحداث", "قانون منع الجرائم", "قانون الجرائم الإلكترونية"),
    ),
    "company": Domain(
        key="company",
        label="شركات وتجارة وحماية مستهلك",
        sources=(
            "قانون-الشركات",
            "قانون_التجارة",
            "قانون-حماية-المستهلك",
            "قانون-البنوك",
            "قانون-حماية-البيانات-الشخصية",
            "قانون-تنظيم-التعامل-بالأصول-الافتراضية",
            "القانون-المدني",
        ),
        absent=("تعليمات مراقب الشركات",),
        jurisdictions=("jordan",),
    ),
    "family": Domain(
        key="family",
        label="أحوال شخصية وطلاق وأسرة",
        sources=("قانون-الأحوال-الشخصية", "قانون-التنفيذ-الشرعي"),
        facts_needed=(
            "نوع عقد الزواج وتاريخه ومكان إبرامه",
            "نوع الفرقة المطلوبة أو الواقعة: طلاق، خلع، تفريق للشقاق والنزاع، نفقة، حضانة",
            "وجود أطفال وأعمارهم ومحل إقامتهم",
            "المهر المعجل والمؤجل وتاريخ الاستحقاق",
        ),
        documents=(
            "وثيقة عقد الزواج أو صك الطلاق / المخالعة",
            "دفتر العائلة وشهادات ميلاد الأطفال",
            "أحكام النفقة أو الحضانة أو محاضر التنفيذ الشرعي",
        ),
        absent=("قانون أصول المحاكمات الشرعية",),
        jurisdictions=("jordan",),
    ),
    "health": Domain(
        key="health",
        label="صحة عامة وتنظيم صحي",
        sources=("قانون-الصحة-العامة",),
        facts_needed=(
            "طبيعة المنشأة أو المخالفة الصحية والتصاريح الرسمية",
            "قرار الإغلاق أو الإنذار أو الضبط الصحي وتاريخه",
            "الإجراءات والتقارير المخبرية أو الطبية المعتمدة",
        ),
        documents=(
            "التراخيص الصحية وسجلات التفتيش",
            "التقارير الطبية أو المخبرية والإنذارات الرسمية",
        ),
        absent=("قانون المسؤولية الطبية والصحية",),
        jurisdictions=("jordan",),
    ),
    "sports": Domain(
        key="sports",
        label="رياضة واتحادات رياضية",
        sources=("نظام-الاتحادات-الرياضية", "قانون-اللجنة-الأولمبية-الأردنية"),
        facts_needed=(
            "صفة الأطراف: لاعب، نادٍ، اتحاد رياضي، أم اللجنة الأولمبية",
            "نوع النزاع: أهلية، انتخابات اتحاد، مخالفة انضباطية، أم عقد رياضي",
            "القرار الرياضي المطعون فيه ولوائح الاتحاد المختص",
        ),
        documents=(
            "النظام الأساسي للاتحاد المعني وقرارات الهيئة العامة",
            "القرارات الانضباطية أو الإدارية الصادرة عن الاتحاد أو اللجنة الأولمبية",
        ),
        absent=("لوائح الاتحاد الدولي المختص (FIFA/CAS)",),
        jurisdictions=("jordan",),
    ),
    "civil": Domain(
        key="civil",
        label="مدني عام",
        sources=("القانون-المدني", "قانون-البينات"),
        absent=("قانون أصول المحاكمات المدنية",),
        jurisdictions=("jordan",),
    ),
    "constitutional": Domain(
        key="constitutional",
        label="دستوري وإداري",
        sources=("الدستور", "قانون-تشكيل-المحاكم"),
        absent=("قانون القضاء الإداري",),
        jurisdictions=("jordan",),
    ),
    "anticorruption": Domain(
        key="anticorruption",
        label="مكافحة غسل الأموال والنزاهة",
        sources=("قانون-مكافحة-غسل-الأموال",),
        facts_needed=(
            "طبيعة الفعل أو المعاملة المالية المشبوهة وتاريخها",
            "صفة الأطراف: موظف عام، مؤسسة مالية، أم شخص اعتباري",
        ),
        documents=(
            "تقارير الاشتباه أو القيود والمستندات المصرفية",
            "محاضر التحقيق والرقابة",
        ),
        absent=("قانون هيئة النزاهة ومكافحة الفساد",),
        jurisdictions=("jordan",),
    ),
    "environment": Domain(
        key="environment",
        label="بيئة ومياه",
        sources=("قانون-حماية-البيئة", "Jordan-National-Water-Strategy"),
        facts_needed=(
            "نوع النشاط أو المنشأة وموقعها وتصاريحها البيئية",
            "طبيعة الضرر أو التلوث البيئي أو المائي وتاريخه",
        ),
        documents=(
            "دراسة تقييم الأثر البيئي والتراخيص الصادرة",
            "تقارير التفتيش البيئي والقياسات المخبرية",
        ),
        absent=("قانون سلطة المياه",),
        jurisdictions=("jordan",),
    ),
    "ip": Domain(
        key="ip",
        label="ملكية فكرية وحق مؤلف وبراءات (دولي)",
        sources=("TRIPS-Agreement", "Berne-Convention", "Paris-Convention"),
        facts_needed=(
            "نوع الحق محل الحماية: مصنف أدبي، علامة تجارية، أم براءة اختراع",
            "تاريخ النشر أو التسجيل أو الأولوية والدول المعنية",
        ),
        documents=(
            "شهادة تسجيل العلامة التجارية أو البراءة أو إثبات الإيداع",
            "عقود الترخيص أو وقائع التعدي",
        ),
        absent=("قانون حماية حق المؤلف الأردني", "قانون العلامات التجارية الأردني"),
        jurisdictions=("international",),
    ),
    "intl_global": Domain(
        key="intl_global",
        label="اتفاقيات الفساد والمناخ والصحة الدولية",
        sources=("UNCAC", "Paris-Agreement", "UNFCCC", "WHO-FCTC"),
        absent=("الالتزامات التنفيذية الوطنية المقررة بالتصديق",),
        jurisdictions=("international",),
    ),
    "finance": Domain(
        key="finance",
        label="بنوك وتأجير تمويلي وضمان ودائع",
        sources=(
            "قانون-البنوك",
            "قانون-التأجير-التمويلي",
            "قانون-مؤسسة-ضمان-الودائع",
            "قانون-أعمال-الصرافة",
            "قانون-إدارة-الودائع-المجمدة",
            "قانون-تملك-الحكومة",
        ),
        absent=("تعليمات البنك المركزي الأردني التفصيلية",),
        jurisdictions=("jordan",),
    ),
    "digital_cyber": Domain(
        key="digital_cyber",
        label="حماية بيانات وأصول رقمية",
        sources=(
            "قانون-حماية-البيانات-الشخصية",
            "قانون-تنظيم-التعامل-بالأصول-الافتراضية",
        ),
        absent=("قانون الجرائم الإلكترونية رقم 17 لسنة 2023",),
        jurisdictions=("jordan",),
    ),
    "international_treaty": Domain(
        key="international_treaty",
        label="قانون دولي ومعاهدات",
        sources=(
            "Vienna-Convention-Law-of-Treaties",
            "UN-Charter",
            "Vienna-Convention-Diplomatic",
            "Vienna-Convention-Consular",
        ),
        facts_needed=(
            "الدول أو الأطراف الدولية المعنية وهل صدّقت على المعاهدة",
            "هل توجد تحفظات أو إعلانات مُبداه عند التصديق",
            "تاريخ الواقعة مقارنة بتاريخ نفاذ المعاهدة",
        ),
        documents=(
            "نص الاتفاقية أو المعاهدة محل النزاع",
            "وثيقة التصديق أو الانضمام والتحفظات إن وُجدت",
        ),
        absent=("صكوك التصديق والتحفظات الوطنية", "أحكام محكمة العدل الدولية"),
        jurisdictions=("international",),
    ),
    "international_trade": Domain(
        key="international_trade",
        label="تجارة دولية وعقود عابرة للحدود",
        sources=("CISG", "قانون_التجارة", "القانون-المدني"),
        facts_needed=(
            "مقر عمل كل من البائع والمشتري وهل هما في دولتين مختلفتين",
            "هل اتفق الطرفان على استبعاد اتفاقية فيينا (CISG) أو اختيار قانون واجب التطبيق",
            "نوع البضاعة وشرط التسليم (Incoterms) وموعد الإخطار بالعيب",
        ),
        documents=(
            "عقد البيع الدولي أو أوامر الشراء والفواتير",
            "بوليصة الشحن ومستندات التسليم والتفتيش",
            "إشعارات عدم المطابقة والمراسلات التجارية",
        ),
        absent=("قواعد الإنكوترمز (Incoterms)", "قانون أصول المحاكمات المدنية"),
    ),
    "international_arbitration": Domain(
        key="international_arbitration",
        label="تحكيم دولي وتنفيذ أحكام أجنبية",
        sources=("New-York-Convention", "UNCITRAL-Model-Law", "قانون-التنفيذ"),
        facts_needed=(
            "مقر التحكيم (Seat) ومكان صدور حكم التحكيم",
            "هل يوجد اتفاق تحكيم مكتوب وصحيح",
            "هل أُعلن الطرف المحكوم عليه بالتحكيم ومُكّن من الدفاع",
            "في أي دولة يُطلب الاعتراف بالحكم أو تنفيذه",
        ),
        documents=(
            "اتفاق التحكيم الأصلي أو العقد المتضمن شرط التحكيم",
            "حكم التحكيم المصدّق وترجمته المعتمدة",
            "إعلانات التبليغ ومحاضر جلسات التحكيم",
        ),
        absent=("قانون التحكيم الأردني رقم 31 لسنة 2001", "قانون تنفيذ الأحكام الأجنبية"),
    ),
    "human_rights": Domain(
        key="human_rights",
        label="حقوق الإنسان الدولية",
        sources=("UDHR", "ICCPR", "ICESCR", "Convention-Against-Torture", "الدستور"),
        facts_needed=(
            "الدولة المعنية وهل صادقت على العهد أو الاتفاقية",
            "الحق المدّعى انتهاكه وتاريخ الواقعة والجهة الحكومية المعنية",
            "هل استُنفدت سبل الانتصاف الوطنية",
        ),
        documents=(
            "قرارات أو محاضر التوقيف أو الإجراءات الإدارية والقضائية",
            "الشكاوى المقدمة أمام المحاكم الوطنية",
        ),
        absent=("البروتوكولات الاختيارية والتحفظات الوطنية",),
    ),
    "international_criminal": Domain(
        key="international_criminal",
        label="قانون جنائي وإنساني دولي",
        sources=("Rome-Statute", "Convention-Against-Torture", "قانون-العقوبات"),
        facts_needed=(
            "جنسية المتهم وإقليم وقوع الأفعال وتاريخها",
            "هل باشرت المحاكم الوطنية تحقيقاً أو محاكمة جدية (مبدأ التكامل)",
        ),
        absent=("اتفاقيات جنيف الأربع وبروتوكولاتها الإضافية",),
    ),
    "maritime": Domain(
        key="maritime",
        label="قانون البحار",
        sources=("UNCLOS",),
        facts_needed=(
            "المنطقة البحرية للواقعة (مياه إقليمية، منطقة اقتصادية خالصة، أعالي البحار)",
            "دولة علم السفينة والدولة الساحلية المعنية",
        ),
        absent=("التشريعات البحرية الوطنية",),
        jurisdictions=("international",),
    ),
}

FALLBACK_DOMAIN = Domain(
    key="other", label="غير محدد",
    sources=tuple(),  # no routing: search the whole corpus
    absent=tuple(),
)


def domain_for(key: str | None) -> Domain:
    return DOMAINS.get((key or "").strip().lower(), FALLBACK_DOMAIN)


def _is_international_chunk(chunk: Chunk) -> bool:
    jur = str(chunk.metadata.get("jurisdiction", "")).lower()
    if jur:
        return jur == "international"
    return "international" in chunk.source.lower()


def source_filter(domain: Domain, framework: str = "auto") -> Callable[[Chunk], bool] | None:
    """Restrict retrieval to a domain's statutes and optional framework scope.

    Routing by domain is what the evaluation review found missing: asked about
    the Real Property Law, retrieval answered from the Civil Code because that
    one file is 38% of the index. A filter costs nothing and removes the whole
    class of error -- but only as a *preference*: ``analyse_issue`` retries
    unfiltered when the filter starves the issue, since a narrative often spans
    domains.
    """
    fw = (framework or "auto").strip().lower()
    wanted = tuple(s.lower() for s in domain.sources)
    jurs = tuple(j.lower() for j in domain.jurisdictions)
    if not wanted and not jurs and fw not in ("international", "jordan"):
        return None

    def predicate(chunk: Chunk) -> bool:
        if fw == "international" and not _is_international_chunk(chunk):
            return False
        if fw == "jordan" and _is_international_chunk(chunk):
            return False
        if not wanted and not jurs:
            return True
        src_hit = any(w in chunk.source.lower() for w in wanted)
        jur_hit = str(chunk.metadata.get("jurisdiction", "")).lower() in jurs
        return src_hit or jur_hit

    return predicate


# --------------------------------------------------------------------------
# Results
# --------------------------------------------------------------------------


@dataclass
class Issue:
    question: str
    domain: str = "other"
    queries: list[str] = field(default_factory=list)
    facts: list[str] = field(default_factory=list)

    def search_terms(self) -> list[str]:
        """Queries to retrieve with; the question itself is always one of them."""
        terms = [q.strip() for q in self.queries if q and q.strip()]
        if self.question.strip() not in terms:
            terms.insert(0, self.question.strip())
        return terms[:4]


@dataclass
class Intake:
    domain: str = "other"
    summary: str = ""
    parties: list[str] = field(default_factory=list)
    timeline: list[dict[str, str]] = field(default_factory=list)
    amounts: list[str] = field(default_factory=list)
    issues: list[Issue] = field(default_factory=list)
    missing_facts: list[str] = field(default_factory=list)
    error: str | None = None


@dataclass
class Finding:
    issue: Issue
    sources: list[RetrievedChunk] = field(default_factory=list)
    analysis: str = ""
    articles: list[str] = field(default_factory=list)
    evidence_needed: list[str] = field(default_factory=list)
    deadline: str = ""
    grounded: bool = False       # the analysis actually cited an excerpt
    insufficient: bool = True    # no sufficient basis in the indexed laws
    filtered: bool = True        # retrieval was restricted to the domain
    error: str | None = None

    @property
    def cited_sources(self) -> list[RetrievedChunk]:
        cited = parse_citations(self.analysis, len(self.sources))
        return [self.sources[i - 1] for i in cited]


@dataclass
class CaseAnalysis:
    narrative: str
    intake: Intake = field(default_factory=Intake)
    findings: list[Finding] = field(default_factory=list)
    position: str = ""
    missing_facts: list[str] = field(default_factory=list)
    documents: list[str] = field(default_factory=list)
    laws_not_indexed: list[str] = field(default_factory=list)
    model: str | None = None
    error: str | None = None

    @property
    def grounded_findings(self) -> list[Finding]:
        return [f for f in self.findings if f.grounded and not f.insufficient]

    def to_dict(self) -> dict[str, Any]:
        """JSON for the HTTP layer: excerpts flattened the way /ask returns them."""
        return {
            "narrative": self.narrative,
            "intake": {
                "domain": self.intake.domain,
                "domain_label": domain_for(self.intake.domain).label,
                "summary": self.intake.summary,
                "parties": self.intake.parties,
                "timeline": self.intake.timeline,
                "amounts": self.intake.amounts,
                "missing_facts": self.intake.missing_facts,
            },
            "findings": [
                {
                    "question": f.issue.question,
                    "domain": f.issue.domain,
                    "domain_label": domain_for(f.issue.domain).label,
                    "queries": f.issue.search_terms(),
                    "analysis": f.analysis,
                    "articles": f.articles,
                    "evidence_needed": f.evidence_needed,
                    "deadline": f.deadline,
                    "grounded": f.grounded,
                    "insufficient": f.insufficient,
                    "filtered": f.filtered,
                    "error": f.error,
                    "sources": [
                        {
                            "n": i,
                            "source": hit.chunk.source,
                            "location": hit.location,
                            "text": hit.text,
                        }
                        for i, hit in enumerate(f.sources, start=1)
                    ],
                }
                for f in self.findings
            ],
            "position": self.position,
            "missing_facts": self.missing_facts,
            "documents": self.documents,
            "laws_not_indexed": self.laws_not_indexed,
            "model": self.model,
            "error": self.error,
        }


# --------------------------------------------------------------------------
# Prompts
# --------------------------------------------------------------------------

INTAKE_SYSTEM = """You structure a legal problem described by a lay person or practitioner (Jordanian domestic law, international law, or cross-border disputes).

Return JSON only, no prose and no code fence:
{
  "domain": one of ["labour","debt","property","criminal","company","civil","constitutional","international_treaty","international_trade","international_arbitration","human_rights","international_criminal","maritime","other"],
  "summary": "one sentence restating the situation neutrally, in Arabic",
  "parties": ["the role each person/state/entity plays, e.g. العامل، البائع، الدولة"],
  "timeline": [{"date": "as given, or وصف نسبي", "event": "what happened"}],
  "amounts": ["any sum, period or quantity that matters, as stated"],
  "issues": [
    {
      "question": "one legal question, in Arabic, answerable from legislation or treaties",
      "domain": "the domain of this issue, from the list above",
      "queries": ["2-3 concise search phrases in statutory/treaty terminology (include English legal terms if the issue involves international treaties/conventions)"],
      "facts": ["the facts from the narrative this issue turns on"]
    }
  ],
  "missing_facts": ["a fact a lawyer would need that the narrative does not give"]
}

Rules:
- Split the narrative into every distinct legal issue it raises, at most six. One issue per legal question; do not merge an unpaid-wages claim with a dismissal claim.
- Phrase "queries" the way legislation and treaties are worded: e.g. البينات، إنهاء الخدمة، التعويض، الحجز، أو للمسائل الدولية: treaty interpretation, diplomatic immunity, arbitral award, CISG, human rights. Keep each query short.
- Do not state the law or the answer here. Do not invent facts, dates or amounts that are not in the narrative.
- Keep user-facing strings in Arabic except enum values and international search phrases when needed."""

ANALYSIS_SYSTEM = """You apply the indexed domestic legislation and/or international legal instruments to one issue of a real case, using only the excerpts in <context>.

Return JSON only, no prose and no code fence:
{
  "insufficient": true if the excerpts do not contain the governing provision, else false,
  "analysis": "Arabic. What the provisions require, applied to these facts. Cite every claim with [n] matching an excerpt id.",
  "articles": ["القانون أو المعاهدة والمادة كما وردت في الاستشهاد، مثل: قانون العمل - المادة 61 أو Vienna Convention - Article 31"],
  "evidence_needed": ["ما يجب إثباته أو إبرازه لإعمال هذا النص"],
  "deadline": "any period or time limit the excerpts impose, with its [n]; empty string if none"
}

Rules:
- Ground every claim in the excerpts. Never use outside knowledge of domestic or international law, and never fill a gap with plausible-sounding detail.
- Respect legal hierarchy and jurisdiction: distinguish binding treaties, model laws/declarations, and domestic statutes; never treat a non-binding declaration or foreign rule as binding national law unless an excerpt establishes it.
- If the excerpts do not settle the issue, set "insufficient": true and say in "analysis" what is missing. Do not answer it anyway. This is the expected outcome for issues governed by a law or treaty not in the excerpts, and it is more useful than a confident guess.
- Never cite an article number that does not appear in an excerpt's location or text.
- If the excerpts conflict, surface the disagreement rather than silently choosing one.
- Apply the law to the facts given; do not restate the article and stop. Where the outcome depends on a fact the narrative lacks (including state ratification or reservations), say which fact and what each way of it would mean.
- No preamble, no advice to hire a lawyer, no disclaimers: the interface carries those."""

POSITION_SYSTEM = """You summarise a completed case analysis for the person whose case it is.

Return JSON only, no prose and no code fence:
{
  "position": "Arabic. 3-6 sentences: where this person stands, strongest points first, each anchored to an issue above. Name the law and article inline.",
  "missing_facts": ["facts still needed, most decisive first"],
  "documents": ["documents or evidence to gather"]
}

Rules:
- Use only the findings given to you. An issue marked insufficient has no basis in the indexed laws: say so plainly in the position rather than treating it as settled.
- Do not restate every finding; give the overall picture and what follows from it.
- No disclaimers and no suggestion to consult a lawyer: the interface carries those."""


# --------------------------------------------------------------------------
# Stages
# --------------------------------------------------------------------------


def _parse_json_object(raw: str) -> dict[str, Any]:
    """Pull the JSON object out of a reply, fence or stray prose included."""
    text = (raw or "").strip()
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end <= start:
        raise ValueError(f"no JSON object in reply: {text[:120]!r}")
    return json.loads(text[start : end + 1])


def _strings(value: Any, limit: int = 12) -> list[str]:
    """Coerce a model-supplied list into clean strings; tolerate a bare string."""
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, list):
        return []
    out = []
    for item in value:
        if isinstance(item, (str, int, float)) and str(item).strip():
            out.append(str(item).strip())
        elif isinstance(item, dict):  # the model sometimes wraps strings in objects
            for key in ("text", "fact", "document", "value", "name"):
                if isinstance(item.get(key), str) and item[key].strip():
                    out.append(item[key].strip())
                    break
    return out[:limit]


def intake(
    narrative: str,
    config: Config = DEFAULT_CONFIG,
    backend: Backend | None = None,
    framework: str = "auto",
) -> Intake:
    """Structure the narrative into facts and issues."""
    backend = backend or get_backend(config)
    user_content = narrative.strip()[: config.case_narrative_chars]
    if framework and framework != "auto":
        user_content = f"[framework: {framework}]\n{user_content}"
    try:
        reply = backend.complete(
            [INTAKE_SYSTEM],
            [{"role": "user", "content": user_content}],
            max_tokens=2000,
            effort="low",
        )
        if reply.refused:
            return Intake(error=f"الطلب مرفوض من المزود: {reply.refusal_detail or 'بدون تفصيل'}")
        payload = _parse_json_object(reply.text)
    except Exception as exc:  # noqa: BLE001 - surfaced to the caller, not raised
        detail = backend.describe_error(exc) if hasattr(backend, "describe_error") else str(exc)
        return Intake(error=f"تعذر تحليل الوقائع: {detail}")

    issues: list[Issue] = []
    for raw in payload.get("issues") or []:
        if isinstance(raw, str):
            issues.append(Issue(question=raw.strip()))
            continue
        if not isinstance(raw, dict):
            continue
        question = str(raw.get("question", "")).strip()
        if not question:
            continue
        issues.append(
            Issue(
                question=question,
                domain=str(raw.get("domain", payload.get("domain", "other"))).strip().lower(),
                queries=_strings(raw.get("queries"), limit=4),
                facts=_strings(raw.get("facts"), limit=6),
            )
        )

    timeline = []
    for row in payload.get("timeline") or []:
        if isinstance(row, dict):
            event = str(row.get("event", "")).strip()
            if event:
                timeline.append({"date": str(row.get("date", "")).strip(), "event": event})
        elif isinstance(row, str) and row.strip():
            timeline.append({"date": "", "event": row.strip()})

    return Intake(
        domain=str(payload.get("domain", "other")).strip().lower(),
        summary=str(payload.get("summary", "")).strip(),
        parties=_strings(payload.get("parties"), limit=8),
        timeline=timeline[:12],
        amounts=_strings(payload.get("amounts"), limit=8),
        issues=issues[: config.case_max_issues],
        missing_facts=_strings(payload.get("missing_facts")),
    )


def _retrieve_for_issue(rag, issue: Issue, domain: Domain, top_k: int, framework: str = "auto"):
    """Union the issue's queries, domain-filtered, falling back to the whole corpus.

    Several short queries beat one long one here: the narrative's wording and the
    statute's wording rarely meet, so the queries are deliberately different
    phrasings and the union is what reaches the model. Ranking is by best rank
    achieved across queries, so a passage that any phrasing ranked first stays
    first.
    """
    predicate = source_filter(domain, framework=framework)
    for attempt, chunk_filter in enumerate((predicate, None)):
        if attempt and predicate is None:
            break  # unfiltered already tried
        best: dict[str, tuple[int, RetrievedChunk]] = {}
        for term in issue.search_terms():
            for rank, hit in enumerate(rag.search(term, top_k=top_k, chunk_filter=chunk_filter)):
                key = hit.chunk.chunk_id
                if key not in best or rank < best[key][0]:
                    best[key] = (rank, hit)
        hits = [hit for _, hit in sorted(best.values(), key=lambda pair: pair[0])]
        if len(hits) >= 2 or chunk_filter is None:
            return hits[:top_k], chunk_filter is not None
    return [], predicate is not None


def analyse_issue(
    rag,
    issue: Issue,
    top_k: int = 8,
    backend: Backend | None = None,
    config: Config | None = None,
    framework: str = "auto",
) -> Finding:
    """Retrieve for one issue and apply the provisions to the facts."""
    config = config or getattr(rag, "config", DEFAULT_CONFIG)
    backend = backend or get_backend(config)
    domain = domain_for(issue.domain)
    hits, filtered = _retrieve_for_issue(rag, issue, domain, top_k, framework=framework)
    finding = Finding(issue=issue, sources=list(hits), filtered=filtered)
    if not hits:
        finding.analysis = "لا توجد نصوص مفهرسة تتعلق بهذه المسألة."
        return finding

    facts = "\n".join(f"- {f}" for f in issue.facts) or "- (الوقائع في نص القضية)"
    prompt = (
        f"{format_context(hits)}\n\n"
        f"<issue>{issue.question}</issue>\n\n"
        f"<facts>\n{facts}\n</facts>"
    )
    try:
        reply = backend.complete(
            [ANALYSIS_SYSTEM], [{"role": "user", "content": prompt}],
            max_tokens=1600, effort="low",
        )
        if reply.refused:
            finding.error = f"الطلب مرفوض من المزود: {reply.refusal_detail or 'بدون تفصيل'}"
            return finding
        payload = _parse_json_object(reply.text)
    except Exception as exc:  # noqa: BLE001
        detail = backend.describe_error(exc) if hasattr(backend, "describe_error") else str(exc)
        finding.error = f"تعذر تحليل المسألة: {detail}"
        return finding

    finding.analysis = str(payload.get("analysis", "")).strip()
    finding.articles = _strings(payload.get("articles"), limit=8)
    finding.evidence_needed = _strings(payload.get("evidence_needed"), limit=8)
    finding.deadline = str(payload.get("deadline", "")).strip()
    finding.insufficient = bool(payload.get("insufficient", False))
    finding.grounded = bool(parse_citations(finding.analysis, len(hits)))
    # A claim with no citation is not grounded, whatever the model asserted.
    if not finding.grounded and not finding.insufficient:
        finding.insufficient = True
        finding.analysis = (finding.analysis + "\n\n(لم يرد استشهاد بأي مقطع، فلا يُعتد بهذا التحليل.)").strip()
    return finding


def _position(
    analysis: CaseAnalysis, backend: Backend, config: Config
) -> tuple[str, list[str], list[str]]:
    """The closing summary, built only from the findings already produced."""
    blocks = []
    for i, finding in enumerate(analysis.findings, start=1):
        state = "لا أساس في النصوص المفهرسة" if finding.insufficient else "مُسند"
        blocks.append(
            f"<finding id=\"{i}\" state=\"{state}\">\n"
            f"المسألة: {finding.issue.question}\n"
            f"المواد: {', '.join(finding.articles) or '-'}\n"
            f"التحليل: {finding.analysis}\n"
            f"</finding>"
        )
    prompt = (
        f"<case>{analysis.narrative.strip()[: config.case_narrative_chars]}</case>\n\n"
        + "\n\n".join(blocks)
    )
    try:
        reply = backend.complete(
            [POSITION_SYSTEM], [{"role": "user", "content": prompt}],
            max_tokens=1200, effort="low",
        )
        if reply.refused:
            return "", [], []
        payload = _parse_json_object(reply.text)
    except Exception:  # noqa: BLE001 - the findings are the deliverable, not this
        return "", [], []
    return (
        str(payload.get("position", "")).strip(),
        _strings(payload.get("missing_facts")),
        _strings(payload.get("documents")),
    )


def analyse_case(
    rag,
    narrative: str,
    top_k: int | None = None,
    backend: Backend | None = None,
    progress: Callable[[str, dict[str, Any]], None] | None = None,
    framework: str = "auto",
) -> CaseAnalysis:
    """Full pipeline: intake, per-issue analysis, then one assembled position.

    ``progress`` is called with ``(event, payload)`` as each stage finishes, so a
    UI can show the issues before the slow part -- one model call per issue --
    has run.
    """
    config = getattr(rag, "config", DEFAULT_CONFIG)
    backend = backend or get_backend(config)
    top_k = top_k or config.case_top_k
    analysis = CaseAnalysis(narrative=narrative, model=getattr(backend, "model", None))

    def emit(event: str, payload: dict[str, Any]) -> None:
        if progress:
            progress(event, payload)

    analysis.intake = intake(narrative, config, backend, framework=framework)
    if analysis.intake.error:
        analysis.error = analysis.intake.error
        emit("error", {"error": analysis.error})
        return analysis
    if not analysis.intake.issues:
        # Fall back to treating the whole narrative as one issue rather than
        # returning nothing: a short narrative often is a single question.
        analysis.intake.issues = [Issue(question=narrative.strip()[:300],
                                        domain=analysis.intake.domain)]
    emit("intake", {
        "domain": analysis.intake.domain,
        "domain_label": domain_for(analysis.intake.domain).label,
        "summary": analysis.intake.summary,
        "issues": [i.question for i in analysis.intake.issues],
    })

    for n, issue in enumerate(analysis.intake.issues, start=1):
        finding = analyse_issue(rag, issue, top_k=top_k, backend=backend, config=config, framework=framework)
        analysis.findings.append(finding)
        emit("finding", {"n": n, "total": len(analysis.intake.issues),
                         "question": issue.question,
                         "insufficient": finding.insufficient,
                         "articles": finding.articles})

    position, missing, documents = _position(analysis, backend, config)
    analysis.position = position

    # Checklists: what the model asked for, plus what this domain always needs.
    domains = [domain_for(analysis.intake.domain)] + [
        domain_for(f.issue.domain) for f in analysis.findings
    ]
    seen_missing = list(dict.fromkeys(
        missing + analysis.intake.missing_facts
        + [f for d in domains for f in d.facts_needed]
    ))
    seen_docs = list(dict.fromkeys(documents + [d for dom in domains for d in dom.documents]))
    analysis.missing_facts = seen_missing[:12]
    analysis.documents = seen_docs[:10]
    analysis.laws_not_indexed = list(dict.fromkeys(
        law for d in domains for law in d.absent
    ))[:8]
    emit("position", {"position": analysis.position,
                      "missing_facts": analysis.missing_facts,
                      "documents": analysis.documents,
                      "laws_not_indexed": analysis.laws_not_indexed})
    return analysis
