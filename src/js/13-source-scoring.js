/* ------------------------------------------------------------------ */
/* 13. Source evaluation — 50 features / 5 groups                      */
/* ------------------------------------------------------------------ */
const SV = (v, note) => ({ v: clamp01(v), note: note || '' });
const UNK = note => ({ v: null, note: note || 'not measurable from available data' });

const FEATURE_GROUPS = [
  { id: 'A', w: 0.22, en: 'Authorship & accountability', fa: 'نویسندگی و پاسخ‌گویی' },
  { id: 'B', w: 0.12, en: 'Publication & freshness', fa: 'انتشار و تازگی' },
  { id: 'C', w: 0.24, en: 'Methodology & transparency', fa: 'روش و شفافیت' },
  { id: 'D', w: 0.24, en: 'Provenance & integrity', fa: 'منشأ و یکپارچگی' },
  { id: 'E', w: 0.18, en: 'Corroboration & consistency', fa: 'تأیید و سازگاری' }
];

const HAS = (d, p) => !!(d.meta && d.meta[p]);
const TEXT_HEAD = (ctx, n = 4000) => (ctx.text || '').slice(0, n);

const FEATURES = [
  /* ---------------- A. Authorship & accountability ---------------- */
  {
    id: 'A1',
    g: 'A',
    w: 0.18,
    en: 'Author identified',
    fa: 'نویسنده شناسایی‌شده',
    d: 'A responsible author is named in metadata, front matter or byline.',
    fn: doc =>
      HAS(doc, 'author')
        ? SV(1, doc.meta.author)
        : doc.meta?.chan?.metadata
          ? SV(0, 'metadata scanned, no author present')
          : UNK()
  },

  {
    id: 'A2',
    g: 'A',
    w: 0.1,
    en: 'Author contact channel',
    fa: 'راه تماس نویسنده',
    d: 'An author e-mail address or profile URL is present.',
    fn: doc =>
      HAS(doc, 'authorEmail') || HAS(doc, 'authorUrl') ? SV(1) : doc.meta?.chan?.metadata ? SV(0) : UNK()
  },

  {
    id: 'A3',
    g: 'A',
    w: 0.14,
    en: 'Responsible organization named',
    fa: 'سازمان مسئول',
    d: 'A publisher, institution or site owner is identified.',
    fn: doc => (HAS(doc, 'publisher') ? SV(1, doc.meta.publisher) : doc.meta?.chan?.metadata ? SV(0) : UNK())
  },

  {
    id: 'A4',
    g: 'A',
    w: 0.08,
    en: 'Author credentials stated',
    fa: 'مدرک نویسنده',
    d: 'Credential markers (PhD, MD, professor, دکتر, استاد …) appear near the author or in the header.',
    fn: (doc, ctx) => {
      if (!HAS(doc, 'author')) return UNK('no author to attach credentials to');
      const head = TEXT_HEAD(ctx, 3000);
      return /(\bph\.?d\b|\bmd\b|\bdr\.|professor|\bprof\.|دکتر|استاد|مهندس|متخصص)/i.test(head)
        ? SV(1, 'credential marker found in the header text')
        : SV(0, 'no credential marker found');
    }
  },

  {
    id: 'A5',
    g: 'A',
    w: 0.1,
    en: 'Author track record in this KB',
    fa: 'سابقه نویسنده در پایگاه',
    d: 'The same author appears on more than one document in this knowledge base.',
    fn: (doc, ctx) => {
      if (!HAS(doc, 'author')) return UNK();
      const a = String(doc.meta.author).trim().toLowerCase();
      const n = ctx.docs.filter(
        d => d.meta?.author && String(d.meta.author).trim().toLowerCase() === a
      ).length;
      return n >= 2 ? SV(1, n + ' documents by this author') : SV(0.4, 'single document by this author');
    }
  },

  {
    id: 'A6',
    g: 'A',
    w: 0.12,
    en: 'Accountable publisher type',
    fa: 'نوع ناشر پاسخ‌گو',
    d: 'Publisher string resembles an institution (university, press, agency, سازمان، دانشگاه …).',
    fn: doc => {
      if (!HAS(doc, 'publisher')) return doc.meta?.chan?.metadata ? SV(0) : UNK();
      return /(inc\b|ltd\b|llc\b|corp\b|university|institute|press|news|agency|journal|society|سازمان|دانشگاه|خبرگزاری|مؤسسه|پژوهشکده)/i.test(
        doc.meta.publisher
      )
        ? SV(1, doc.meta.publisher)
        : SV(0.4, 'publisher present but not institution-like');
    }
  },

  {
    id: 'A7',
    g: 'A',
    w: 0.1,
    en: 'Byline / date consistency',
    fa: 'سازگاری امضا و تاریخ',
    d: 'A publication date exists and is not in the future.',
    fn: doc => {
      const pd = doc.meta?.pubDate;
      if (!pd) return doc.meta?.chan?.metadata ? SV(0, 'no publication date') : UNK();
      const ts = Date.parse(pd);
      if (isNaN(ts)) return SV(0.2, 'unparseable date: ' + pd);
      return ts <= Date.now() ? SV(1, pd) : SV(0, 'date is in the future');
    }
  },

  {
    id: 'A8',
    g: 'A',
    w: 0.06,
    en: 'License or terms present',
    fa: 'مجوز یا شرایط',
    d: 'A license, copyright or terms statement is present.',
    fn: (doc, ctx) =>
      HAS(doc, 'license')
        ? SV(1, doc.meta.license)
        : /(creative commons|©|copyright|all rights reserved|حق نشر|کلیه حقوق)/i.test(TEXT_HEAD(ctx, 6000))
          ? SV(0.7, 'copyright/license phrase found in text')
          : doc.meta?.chan?.metadata
            ? SV(0)
            : UNK()
  },

  {
    id: 'A9',
    g: 'A',
    w: 0.07,
    en: 'Author profile link',
    fa: 'پیوند نمایه نویسنده',
    d: 'A resolvable author profile URL is recorded.',
    fn: doc => (HAS(doc, 'authorUrl') ? SV(1) : doc.meta?.chan?.metadata ? SV(0) : UNK())
  },

  {
    id: 'A10',
    g: 'A',
    w: 0.05,
    en: 'Institutional domain suffix',
    fa: 'پسوند دامنه سازمانی',
    d: 'Hostname uses .gov/.edu/.ac.ir/.org. WEAK SIGNAL — explicitly not proof of reliability.',
    fn: doc => {
      if (!doc.sourceUrl) return UNK('not a URL source');
      try {
        const h = new URL(doc.sourceUrl).hostname.toLowerCase();
        return /(\.gov|\.edu|\.ac\.[a-z]{2}|\.org|\.mil)$/.test(h)
          ? SV(0.8, h + ' (weak signal only)')
          : SV(0.3, h + ' (weak signal only)');
      } catch {
        return UNK('unparseable URL');
      }
    }
  },

  /* ---------------- B. Publication & freshness ---------------- */
  {
    id: 'B1',
    g: 'B',
    w: 0.18,
    en: 'Publication date present',
    fa: 'تاریخ انتشار موجود',
    d: 'The document carries a publication date.',
    fn: doc => (doc.meta?.pubDate ? SV(1, doc.meta.pubDate) : doc.meta?.chan?.metadata ? SV(0) : UNK())
  },

  {
    id: 'B2',
    g: 'B',
    w: 0.18,
    en: 'Freshness',
    fa: 'تازگی',
    d: 'Age of the publication date. ≤30d=1, ≤1y=0.6, ≤3y=0.3, older=0.1.',
    fn: doc => {
      const ts = Date.parse(doc.meta?.pubDate || '');
      if (isNaN(ts)) return UNK('no parseable publication date');
      const days = (Date.now() - ts) / 86400000;
      const v = days <= 30 ? 1 : days <= 365 ? 0.6 : days <= 1095 ? 0.3 : 0.1;
      return SV(v, Math.round(days) + ' days old');
    }
  },

  {
    id: 'B3',
    g: 'B',
    w: 0.08,
    en: 'Date precision',
    fa: 'دقت تاریخ',
    d: 'Full date = 1, month-level = 0.6, year only = 0.3.',
    fn: doc => {
      const pd = String(doc.meta?.pubDate || '').trim();
      if (!pd) return UNK();
      if (/^\d{4}-\d{2}-\d{2}/.test(pd) || /^\d{4}-\d{2}-\d{2}T/.test(pd)) return SV(1, 'full date');
      if (/^\d{4}-\d{2}$/.test(pd)) return SV(0.6, 'month precision');
      if (/^\d{4}$/.test(pd)) return SV(0.3, 'year only');
      return SV(0.5, 'unstructured date string');
    }
  },

  {
    id: 'B4',
    g: 'B',
    w: 0.1,
    en: 'Revision / version information',
    fa: 'اطلاعات نسخه',
    d: 'A version or revision marker exists (metadata or text).',
    fn: (doc, ctx) =>
      HAS(doc, 'version') || doc.version > 1
        ? SV(1, 'KB version ' + doc.version)
        : /(revision|version\s*\d|نسخه|ویرایش|بازنگری)/i.test(TEXT_HEAD(ctx, 5000))
          ? SV(0.7, 'revision phrase found in text')
          : SV(0, 'no revision information found')
  },

  {
    id: 'B5',
    g: 'B',
    w: 0.1,
    en: 'Last-updated marker',
    fa: 'نشانگر آخرین به‌روزرسانی',
    d: 'A last-modified date is present in metadata or text.',
    fn: (doc, ctx) =>
      HAS(doc, 'lastUpdated')
        ? SV(1, doc.meta.lastUpdated)
        : /(last\s+updated|updated\s+on|آخرین\s+به‌روزرسانی|تاریخ\s+به‌روزرسانی)/i.test(TEXT_HEAD(ctx, 6000))
          ? SV(0.7, 'update phrase found in text')
          : SV(0)
  },

  {
    id: 'B6',
    g: 'B',
    w: 0.1,
    en: 'Update recency',
    fa: 'تازگی به‌روزرسانی',
    d: 'How recently the document was updated, when an update date is known.',
    fn: (doc, ctx) => {
      const s = doc.meta?.lastUpdated || doc.meta?.pubDate;
      const ts = Date.parse(s || '');
      if (isNaN(ts)) return UNK('no update date');
      const days = (Date.now() - ts) / 86400000;
      return SV(days <= 90 ? 1 : days <= 365 ? 0.6 : days <= 1095 ? 0.3 : 0.1, Math.round(days) + ' days');
    }
  },

  {
    id: 'B7',
    g: 'B',
    w: 0.1,
    en: 'Date is not in the future',
    fa: 'تاریخ آینده نیست',
    d: 'Publication date is not later than now.',
    fn: doc => {
      const ts = Date.parse(doc.meta?.pubDate || '');
      if (isNaN(ts)) return UNK();
      return ts <= Date.now() ? SV(1) : SV(0, 'future-dated source');
    }
  },

  {
    id: 'B8',
    g: 'B',
    w: 0.06,
    en: 'Stable URL',
    fa: 'نشانی پایدار',
    d: 'URL has no tracking or session query parameters.',
    fn: doc => {
      if (!doc.sourceUrl) return UNK('not a URL source');
      try {
        const u = new URL(doc.sourceUrl);
        const bad = [...u.searchParams.keys()].some(k => /^(utm_|fbclid|gclid|session|sid|ref)/i.test(k));
        return bad
          ? SV(0.3, 'tracking parameters present')
          : SV(1, u.pathname.length > 1 ? 'clean path' : 'root path');
      } catch {
        return UNK();
      }
    }
  },

  {
    id: 'B9',
    g: 'B',
    w: 0.05,
    en: 'Canonical link declared',
    fa: 'پیوند متعارف',
    d: 'The page declares a canonical URL.',
    fn: doc => (HAS(doc, 'canonical') ? SV(1, doc.meta.canonical) : doc.meta?.chan?.html ? SV(0) : UNK())
  },

  {
    id: 'B10',
    g: 'B',
    w: 0.05,
    en: 'Retrieval timestamp recorded',
    fa: 'زمان بازیابی ثبت‌شده',
    d: 'The moment the source was captured is recorded (traceability).',
    fn: doc => (doc.meta?.fetchedAt || doc.meta?.extraction?.extractedAt ? SV(1) : SV(0))
  },

  /* ---------------- C. Methodology & transparency ---------------- */
  {
    id: 'C1',
    g: 'C',
    w: 0.16,
    en: 'References section detected',
    fa: 'بخش منابع',
    d: 'A references/bibliography/footnotes section is detected.',
    fn: (doc, ctx) =>
      /(^|\n)\s*(references|bibliography|works cited|sources|منابع|کتاب‌نامه|پانوشت)\s*:?\s*(\n|$)/i.test(
        ctx.text || ''
      )
        ? SV(1)
        : SV(0, 'no references heading found')
  },

  {
    id: 'C2',
    g: 'C',
    w: 0.14,
    en: 'Citation density',
    fa: 'چگالی ارجاع',
    d: 'Count of numeric or bracketed citations. ≥5=1, 2–4=0.6, 1=0.3.',
    fn: (doc, ctx) => {
      const t = TEXT_HEAD(ctx, 60000);
      const n = (t.match(/\[\d{1,3}\]|\(\d{4}\)|\bdoi:\s*10\.|https?:\/\/\S+/gi) || []).length;
      return SV(n >= 5 ? 1 : n >= 2 ? 0.6 : n === 1 ? 0.3 : 0, n + ' citation-like markers');
    }
  },

  {
    id: 'C3',
    g: 'C',
    w: 0.12,
    en: 'Links to primary sources',
    fa: 'پیوند به منابع اولیه',
    d: 'Inline links point to primary domains (doi.org, arxiv, *.gov, official docs).',
    fn: (doc, ctx) => {
      const t = TEXT_HEAD(ctx, 60000);
      const m = t.match(/https?:\/\/[^\s)>\]]+/g) || [];
      if (!m.length)
        return doc.sourceType === 'url' || doc.sourceType === 'html' ? SV(0) : UNK('no links present');
      const primary = m.filter(u =>
        /(doi\.org|arxiv\.org|pubmed|\.gov|\.edu|who\.int|un\.org|europa\.eu)/i.test(u)
      ).length;
      return SV(
        clamp01(primary / Math.max(3, m.length * 0.2)),
        primary + ' primary-ish links of ' + m.length
      );
    }
  },

  {
    id: 'C4',
    g: 'C',
    w: 0.1,
    en: 'Methods section detected',
    fa: 'بخش روش',
    d: 'A methods/methodology section heading is detected.',
    fn: (doc, ctx) =>
      /(^|\n)\s*(methods?|methodology|materials and methods|procedure|روش(‌| )?کار|روش پژوهش|مواد و روش‌ها)\s*:?\s*(\n|$)/i.test(
        ctx.text || ''
      )
        ? SV(1)
        : SV(0)
  },

  {
    id: 'C5',
    g: 'C',
    w: 0.1,
    en: 'Limitations acknowledged',
    fa: 'بیان محدودیت‌ها',
    d: 'Limitations, caveats or uncertainty are explicitly discussed.',
    fn: (doc, ctx) =>
      /(limitation|caveat|uncertaint|further research|confound|محدودیت|عدم قطعیت|توجه به این نکته)/i.test(
        TEXT_HEAD(ctx, 60000)
      )
        ? SV(1)
        : SV(0)
  },

  {
    id: 'C6',
    g: 'C',
    w: 0.08,
    en: 'Data availability statement',
    fa: 'بیانیه دسترسی به داده',
    d: 'Data availability or dataset access is described.',
    fn: (doc, ctx) =>
      /(data availability|data are available|dataset available|supplementary data|داده‌ها در دسترس|دسترسی به داده)/i.test(
        TEXT_HEAD(ctx, 60000)
      )
        ? SV(1)
        : SV(0)
  },

  {
    id: 'C7',
    g: 'C',
    w: 0.1,
    en: 'Attributed quotations',
    fa: 'نقل‌قول با انتساب',
    d: 'Quoted passages carry attribution.',
    fn: (doc, ctx) => {
      const t = TEXT_HEAD(ctx, 60000);
      const quotes = (t.match(/["“][^"”]{20,300}["”]/g) || []).length;
      const attributed = (t.match(/(said|according to|stated|گفت|به گفته|بر اساس)/gi) || []).length;
      if (!quotes) return SV(0.5, 'no direct quotations');
      return SV(clamp01(attributed / quotes), attributed + ' attributions / ' + quotes + ' quotes');
    }
  },

  {
    id: 'C8',
    g: 'C',
    w: 0.08,
    en: 'Sample or dataset named',
    fa: 'نمونه یا مجموعه داده',
    d: 'A sample size, cohort or dataset identifier is named.',
    fn: (doc, ctx) =>
      /(\bn\s*=\s*\d+|sample size|participants|respondents|حجم نمونه|شرکت‌کنندگان|نفر)/i.test(
        TEXT_HEAD(ctx, 60000)
      )
        ? SV(1)
        : SV(0)
  },

  {
    id: 'C9',
    g: 'C',
    w: 0.07,
    en: 'Quantitative content',
    fa: 'محتوای کمّی',
    d: 'The document contains statistics or measured quantities.',
    fn: (doc, ctx) => {
      const t = TEXT_HEAD(ctx, 60000);
      const n = (t.match(/\d+(?:[.,]\d+)?\s*(%|percent|درصد|million|billion|میلیون|میلیارد)?/g) || []).length;
      const meaningful = (
        t.match(/\d+(?:[.,]\d+)?\s*(%|percent|درصد|million|billion|میلیون|میلیارد)/gi) || []
      ).length;
      return SV(clamp01(meaningful / 5), meaningful + ' unit-bearing numbers, ' + n + ' numbers total');
    }
  },

  {
    id: 'C10',
    g: 'C',
    w: 0.05,
    en: 'Conflict-of-interest statement',
    fa: 'بیانیه تعارض منافع',
    d: 'A conflict-of-interest or funding statement is present.',
    fn: (doc, ctx) =>
      /(conflict of interest|competing interests|funding|grant|تعارض منافع|منافع|حمایت مالی|بودجه)/i.test(
        TEXT_HEAD(ctx, 60000)
      )
        ? SV(1)
        : SV(0)
  },

  /* ---------------- D. Provenance & integrity ---------------- */
  {
    id: 'D1',
    g: 'D',
    w: 0.14,
    en: 'Content hash recorded',
    fa: 'هش محتوا ثبت‌شده',
    d: 'A content hash is stored for integrity and duplicate detection.',
    fn: doc => (doc.contentHash ? SV(1, doc.hashAlgo + ' · ' + doc.contentHash.slice(0, 16) + '…') : SV(0))
  },

  {
    id: 'D2',
    g: 'D',
    w: 0.14,
    en: 'Original preserved',
    fa: 'متن اصلی حفظ‌شده',
    d: 'The original source text is preserved alongside the normalized form.',
    fn: (doc, ctx) => (ctx.hasRaw ? SV(1, 'original text stored') : SV(0, 'original text missing'))
  },

  {
    id: 'D3',
    g: 'D',
    w: 0.12,
    en: 'Extraction quality',
    fa: 'کیفیت استخراج',
    d: 'Ratio of printable characters — a proxy for clean text extraction.',
    fn: doc => {
      const q = doc.meta?.extraction?.quality;
      if (q == null) return UNK();
      return SV(q, (q * 100).toFixed(1) + '% printable characters');
    }
  },

  {
    id: 'D4',
    g: 'D',
    w: 0.08,
    en: 'Clean encoding',
    fa: 'کدگذاری سالم',
    d: 'Low rate of replacement/mojibake characters.',
    fn: (doc, ctx) => {
      const t = TEXT_HEAD(ctx, 60000);
      if (!t.length) return UNK();
      const bad = (t.match(/\uFFFD|Ã.|Â./g) || []).length;
      const ratio = bad / t.length;
      return SV(clamp01(1 - ratio * 100), bad + ' suspicious sequences');
    }
  },

  {
    id: 'D5',
    g: 'D',
    w: 0.06,
    en: 'Language detected',
    fa: 'زبان تشخیص‌داده‌شده',
    d: 'A language was detected for the document.',
    fn: doc => (doc.lang && doc.lang !== 'und' ? SV(1, doc.lang) : SV(0, 'undetermined'))
  },

  {
    id: 'D6',
    g: 'D',
    w: 0.14,
    en: 'Not a duplicate',
    fa: 'تکراری نبودن',
    d: 'No other live document in this knowledge base has the same content hash.',
    fn: (doc, ctx) => {
      const dupes = ctx.docs.filter(
        d => d.id !== doc.id && d.contentHash === doc.contentHash && d.status !== 'superseded'
      );
      return dupes.length ? SV(0, dupes.length + ' exact duplicate(s)') : SV(1, 'unique content hash');
    }
  },

  {
    id: 'D7',
    g: 'D',
    w: 0.1,
    en: 'Low near-duplicate similarity',
    fa: 'شباهت پایین با نسخه‌های نزدیک',
    d: 'Maximum 5-gram Jaccard similarity against other documents (lower is better).',
    fn: (doc, ctx) => {
      if (!ctx.nearDup) return UNK('not enough comparable documents');
      return SV(
        clamp01(1 - ctx.nearDup.max),
        'max similarity ' +
          (ctx.nearDup.max * 100).toFixed(0) +
          '% vs "' +
          (ctx.nearDup.withTitle || 'n/a') +
          '"'
      );
    }
  },

  {
    id: 'D8',
    g: 'D',
    w: 0.07,
    en: 'Active content stripped',
    fa: 'حذف محتوای فعال',
    d: 'Scripts/styles were removed before text extraction (HTML sources).',
    fn: doc => {
      if (doc.meta?.chan?.html)
        return SV(1, doc.meta.scriptsStripped ? 'scripts detected and stripped' : 'no scripts found');
      if (doc.sourceType === 'url' || doc.sourceType === 'html') return SV(1);
      return UNK('not a markup source');
    }
  },

  {
    id: 'D9',
    g: 'D',
    w: 0.08,
    en: 'Primary source type',
    fa: 'نوع منبع اولیه',
    d: 'Structured data (csv/json) and plain text rank as more primary than secondary HTML.',
    fn: doc => {
      const m = { csv: 1, json: 1, text: 0.9, markdown: 0.8, pdf: 0.7, html: 0.6, url: 0.6 };
      const v = m[doc.sourceType];
      return v == null ? UNK() : SV(v, doc.sourceType);
    }
  },

  {
    id: 'D10',
    g: 'D',
    w: 0.07,
    en: 'Source readable at ingest',
    fa: 'خوانایی منبع هنگام ورود',
    d: 'The source was successfully read and fully processed at ingest time.',
    fn: doc => (doc.status === 'indexed' ? SV(1) : SV(0, 'status: ' + doc.status))
  },

  /* ---------------- E. Corroboration & consistency ---------------- */
  {
    id: 'E1',
    g: 'E',
    w: 0.18,
    en: 'Independent corroborating sources',
    fa: 'منابع تأییدکننده مستقل',
    d: 'Other documents share substantive vocabulary and are not near-duplicates. 0=0, 1=0.4, 2=0.7, ≥3=1.',
    fn: (doc, ctx) => {
      const n = ctx.corroborators.length;
      return SV(n === 0 ? 0 : n === 1 ? 0.4 : n === 2 ? 0.7 : 1, n + ' topically related source(s)');
    }
  },

  {
    id: 'E2',
    g: 'E',
    w: 0.14,
    en: 'Cross-source term overlap',
    fa: 'همپوشانی واژگانی بین منابع',
    d: 'Mean Jaccard overlap of top terms with the corroborating sources.',
    fn: (doc, ctx) => {
      if (!ctx.corroborators.length) return UNK('no related sources');
      return SV(
        ctx.corroborators.reduce((a, c) => a + c.overlap, 0) / ctx.corroborators.length,
        'mean overlap ' +
          ((ctx.corroborators.reduce((a, c) => a + c.overlap, 0) / ctx.corroborators.length) * 100).toFixed(
            0
          ) +
          '%'
      );
    }
  },

  {
    id: 'E3',
    g: 'E',
    w: 0.16,
    en: 'No detected contradictions',
    fa: 'نبود تناقض شناسایی‌شده',
    d: 'Heuristic scan of high-overlap sentence pairs found no negation/number mismatch.',
    fn: (doc, ctx) => {
      if (ctx.contradictions == null) return UNK('not enough comparable sources');
      return ctx.contradictions === 0
        ? SV(1, 'no contradictory pairs detected')
        : SV(clamp01(1 - ctx.contradictions / 5), ctx.contradictions + ' contradictory pair(s) flagged');
    }
  },

  {
    id: 'E4',
    g: 'E',
    w: 0.08,
    en: 'Author appears in multiple documents',
    fa: 'حضور نویسنده در چند سند',
    d: 'The same author contributes more than one document to this KB.',
    fn: (doc, ctx) => {
      if (!HAS(doc, 'author')) return UNK();
      const a = String(doc.meta.author).toLowerCase().trim();
      const n = ctx.docs.filter(
        d => d.meta?.author && String(d.meta.author).toLowerCase().trim() === a
      ).length;
      return n >= 2 ? SV(1, n + ' documents') : SV(0, 'only one document');
    }
  },

  {
    id: 'E5',
    g: 'E',
    w: 0.1,
    en: 'Referenced by other documents',
    fa: 'ارجاع از سوی اسناد دیگر',
    d: "Another document in the KB mentions this document's title or URL.",
    fn: (doc, ctx) => {
      const needle = referenceNeedle(doc);
      if (!needle) return UNK('title/URL too short to match');
      const n = ctx.referencedBy || 0;
      return n ? SV(1, n + ' document(s) reference it') : SV(0, 'no internal references found');
    }
  },

  {
    id: 'E6',
    g: 'E',
    w: 0.08,
    en: 'Numeric agreement with peers',
    fa: 'توافق عددی با منابع دیگر',
    d: 'Shared unit-bearing numbers agree with corroborating sources (no conflicting values for the same context).',
    fn: (doc, ctx) => {
      if (!ctx.corroborators.length) return UNK('no related sources');
      return ctx.numericConflict === 0
        ? SV(1, 'no conflicting numeric pairs')
        : SV(clamp01(1 - ctx.numericConflict / 4), ctx.numericConflict + ' conflicting numeric pair(s)');
    }
  },

  {
    id: 'E7',
    g: 'E',
    w: 0.08,
    en: 'Topical cohesion',
    fa: 'انسجام موضوعی',
    d: "The document's own chunks share vocabulary (internal coherence).",
    fn: (doc, ctx) => {
      if (!ctx.chunks || ctx.chunks.length < 2) return UNK('single chunk');
      const sets = ctx.chunks.slice(0, 30).map(c => new Set(tokenize(c.norm || '')));
      let sum = 0,
        n = 0;
      for (let i = 0; i < sets.length; i++)
        for (let j = i + 1; j < sets.length; j++) {
          sum += jaccard(sets[i], sets[j]);
          n++;
        }
      return SV(n ? sum / n : 0, 'mean chunk overlap ' + (n ? ((sum / n) * 100).toFixed(0) : 0) + '%');
    }
  },

  {
    id: 'E8',
    g: 'E',
    w: 0.06,
    en: 'Named entity coverage',
    fa: 'پوشش موجودیت‌های نام‌دار',
    d: 'Named entities (capitalized Latin sequences, organizations) are identifiable.',
    fn: (doc, ctx) => {
      const t = TEXT_HEAD(ctx, 60000);
      const ents = new Set(t.match(/\b[A-Z][a-zA-Z]{2,}(?:\s+[A-Z][a-zA-Z]{2,}){0,3}\b/g) || []);
      return SV(clamp01(ents.size / 30), ents.size + ' distinct capitalized sequences');
    }
  },

  {
    id: 'E9',
    g: 'E',
    w: 0.07,
    en: 'Claim specificity',
    fa: 'ویژگی ادعا',
    d: 'The text contains dates, quantities or proper names rather than only vague language.',
    fn: (doc, ctx) => {
      const t = TEXT_HEAD(ctx, 60000);
      const dates = (t.match(/\b(19|20)\d{2}\b/g) || []).length;
      const nums = (t.match(/\d+(?:[.,]\d+)?/g) || []).length;
      return SV(clamp01((dates + nums) / 40), dates + ' years, ' + nums + ' numbers');
    }
  },

  {
    id: 'E10',
    g: 'E',
    w: 0.05,
    en: 'Source diversity among peers',
    fa: 'تنوع منابع در میان همتایان',
    d: 'Corroborating sources come from different domains/authors — not copies of the same origin.',
    fn: (doc, ctx) => {
      if (!ctx.corroborators.length) return UNK('no related sources');
      const keys = new Set(ctx.corroborators.map(c => c.origin));
      return SV(
        clamp01(keys.size / Math.max(2, ctx.corroborators.length)),
        keys.size + ' distinct origin(s)'
      );
    }
  }
];

/** The string other documents would use to mention this one ('' if too short). */
function referenceNeedle(doc) {
  const needle = (doc.sourceUrl || doc.title || '').toLowerCase();
  return needle.length >= 8 ? needle : '';
}

function originLabel(doc) {
  if (!doc.sourceUrl) return 'file:' + (doc.filename || doc.title);
  try {
    return new URL(doc.sourceUrl).hostname;
  } catch {
    return 'url';
  }
}

/** Build the per-document evaluation context (expensive parts computed once). */
async function buildEvalContext(doc, allDocs) {
  const docs = allDocs.filter(d => isLiveDoc(d) || d.id === doc.id);
  const chunks = await reqP(tx('chunks').index('docId').getAll(doc.id));
  const contentRec = await idbGet('content', doc.id);
  const text = contentRec ? contentRec.raw : '';

  // Top terms of this doc (by tf, stopwords already removed)
  const tf = new Map();
  for (const tk of tokenize(contentRec ? contentRec.norm : '')) tf.set(tk, (tf.get(tk) || 0) + 1);
  const myTop = new Set(
    [...tf.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 40)
      .map(e => e[0])
  );

  // Corroborators: documents sharing >= 5 of my top terms, not near-duplicates
  const corroborators = [];
  let nearDup = null;
  let referencedBy = 0;
  const needle = referenceNeedle(doc);
  const myShingles = nearDupShingles(text);
  for (const other of docs) {
    if (other.id === doc.id) continue;
    const oc = await idbGet('content', other.id);
    if (!oc) continue;
    if (needle && oc.raw.toLowerCase().includes(needle)) referencedBy++;
    const theirs = new Set(tokenize(oc.norm).slice(0, 4000));
    const shared = [...myTop].filter(tk => theirs.has(tk)).length;
    const sim = jaccard(myShingles, nearDupShingles(oc.raw));
    if (!nearDup || sim > nearDup.max) nearDup = { max: sim, withTitle: other.title };
    if (shared >= 5 && sim < 0.6) {
      corroborators.push({
        id: other.id,
        title: other.title,
        overlap: shared / Math.max(1, myTop.size),
        origin: originLabel(other),
        text: oc.raw
      });
    }
  }
  corroborators.sort((a, b) => b.overlap - a.overlap);
  const top = corroborators.slice(0, 8);

  const sentences = s =>
    splitSentences(s)
      .slice(0, 120)
      .filter(x => x.length > 25);
  const mine = sentences(text);
  const found = top.flatMap(c => findContradictions(mine, sentences(c.text), 0.45));

  return {
    docs,
    chunks,
    text,
    hasRaw: !!text,
    nearDup,
    referencedBy,
    corroborators: top,
    contradictions: top.length ? found.filter(f => f.negMismatch).length : null,
    numericConflict: top.length ? found.filter(f => f.numMismatch).length : null
  };
}

/**
 * evaluateSource(doc, ctx) -> explainable score
 * Keeps three dimensions strictly separate:
 *   quality  = this function
 *   evidence = computed at query time by the answer engine
 *   relevance= BM25 score
 */
function evaluateSource(doc, ctx) {
  const features = [];
  for (const f of FEATURES) {
    let out;
    try {
      out = f.fn(doc, ctx);
    } catch (e) {
      out = UNK('evaluation error: ' + e.message);
    }
    if (!out) out = UNK();
    features.push({
      id: f.id,
      group: f.g,
      weight: f.w,
      en: f.en,
      fa: f.fa,
      definition: f.d,
      value: out.v,
      note: out.note || ''
    });
  }
  const groups = FEATURE_GROUPS.map(g => {
    const fs = features.filter(f => f.group === g.id);
    const known = fs.filter(f => f.value != null);
    const wsum = known.reduce((a, f) => a + f.weight, 0);
    const score = wsum > 0 ? known.reduce((a, f) => a + f.weight * f.value, 0) / wsum : null;
    return {
      id: g.id,
      en: g.en,
      fa: g.fa,
      weight: g.w,
      score,
      knownCount: known.length,
      total: fs.length,
      coverage: fs.length ? known.length / fs.length : 0
    };
  });
  const knownGroups = groups.filter(g => g.score != null);
  const gw = knownGroups.reduce((a, g) => a + g.weight, 0);
  const overall = gw > 0 ? knownGroups.reduce((a, g) => a + g.weight * g.score, 0) / gw : null;
  const knownFeatures = features.filter(f => f.value != null).length;

  return {
    version: SCORE_VERSION,
    computedAt: nowISO(),
    overall,
    coverage: knownFeatures / features.length,
    knownFeatures,
    totalFeatures: features.length,
    groups,
    features,
    disclaimer:
      'Source quality is estimated from measurable document properties only. ' +
      'Unknown signals are marked unknown rather than invented. Popularity, HTTPS, domain age and search rank ' +
      'are not used as evidence of truth. This is not a fact-checking result.'
  };
}
