/**
 * bankSmsTemplates.js — How each bank's transaction SMS reads (the data for bankSms.js)
 *
 * To add a bank (full guide: docs/BANK_SMS.md):
 *  1. add `{ bankId, senders, templates }` below — `bankId` from config/banks.config.js
 *  2. write each message shape as a template: a regex anchored on the whole message, after
 *     normalizeSmsText (ASCII digits, one trimmed line per line), with the named groups bankSms.js
 *     lists (amount required; balance, account, card, date, time, kind, desc)
 *  3. add real sample messages (numbers changed) to api/tests/unit/bankSms.test.js
 *
 * Lines are joined with "\n". Reusable pieces are in P below.
 */

/** Pattern pieces shared by the templates */
const P = {
  // An amount with separators, the sign on either side ("397,500-", "-397,500", "+1,000")
  amount: String.raw`[+-]?\d[\d,]*[+-]?`,
  // A balance, possibly negative
  balance: String.raw`-?\d[\d,]*-?`,
  // A Shamsi date: MM/DD, YY/MM/DD or YYYY/MM/DD
  date: String.raw`(?:\d{2,4}[/.-])?\d{1,2}[/.-]\d{1,2}`,
  time: String.raw`\d{1,2}:\d{2}`,
  // Account or card digits, possibly masked
  digits: String.raw`[\d*]{4,26}`,
};

const re = (source) => new RegExp(source, 'u');

/**
 * The category a recorded message starts in, from what the message itself says it is (the `desc`
 * a template reads, e.g. Shahr's «سود»), for every bank: the first rule of the transaction's
 * direction with one of its words in the description (a whole word) wins; the user can still
 * change it in the form. To add one: a row here, with a category of the incomes (credit) or the
 * expenses (debit) — utils/categoryDocument.js. Docs: docs/BANK_SMS.md.
 * @type {Array<{ direction: 'credit'|'debit', words: string[], category: string }>}
 */
export const SMS_DESCRIPTION_CATEGORIES = [
  // The bank's interest on a deposit account
  { direction: 'credit', words: ['سود'], category: 'investment' }, // i18n-ignore
  // A loan's installment (Mellat «پرداخت بدهی ش.ق», Blu «بازپرداخت بدهی وام», Post Bank «شماره تسهیلات»)
  { direction: 'debit', words: ['بدهی', 'قسط', 'تسهیلات'], category: 'installments' }, // i18n-ignore
];

/** @type {import('./bankSms.js').BankSmsBank[]} */
export const BANK_SMS_TEMPLATES = [
  {
    bankId: 'parsian',
    senders: ['PARSIANBANK'],
    templates: [
      {
        // 30101540968603
        // مبلغ:397,500-
        // مانده:81,294,045
        // 07/06
        // 14:49
        id: 'parsian-balance',
        unit: 'rial',
        direction: 'sign',
        pattern: re(String.raw`^(?<account>${P.digits})\nمبلغ\s?:\s?(?<amount>${P.amount})\nمانده\s?:\s?(?<balance>${P.balance})\n(?<date>${P.date})\n(?<time>${P.time})$`), // i18n-ignore
      },
    ],
  },
  {
    // Ewano card, Parsian's wallet: its own balance (not a Parsian account), sent from PARSIANBANK
    // too — the sender's Parsian templates are tried first, then these
    bankId: 'ewano',
    senders: ['PARSIANBANK'],
    templates: [
      {
        // برداشت مبلغ 98,306,141 ریال از موجودی اوانو کارت
        // مانده کارت: 0 ریال
        // زمان: 1405/07/12-08:46:38
        // ewano
        // Powered by Vee
        // (a deposit: «واریز مبلغ … ریال به موجودی اوانوکارت»; the closing lines may be missing)
        id: 'ewano-balance',
        unit: 'rial',
        direction: { debit: ['برداشت', 'خرید', 'پرداخت', 'انتقال'], credit: ['واریز'] }, // i18n-ignore
        pattern: re(String.raw`^(?<kind>[^\d\n]+?)\s?مبلغ\s?(?<amount>${P.amount})\s?ریال\s?(?:از|به)\s?موجودی\s?اوانو[\s\u200c]?کارت\nمانده کارت\s?:\s?(?<balance>${P.balance})\s?ریال\nزمان\s?:\s?(?<date>${P.date})-(?<time>${P.time})(?::\d{2})?(?:\n[A-Za-z][A-Za-z ]*)*$`), // i18n-ignore
      },
    ],
  },
  {
    bankId: 'blu',
    senders: ['+989999987641'],
    templates: [
      {
        // One shape for every Blu transaction:
        //   بلو
        //   <title>                                  (optional: «برداشت پول», «واریز پول»,
        //                                             «برداشت رُند», «رندباکس», ...)
        //   سینا عزیز، <amount> ریال [بابت <purpose>]، از حساب شما پرید.   (or «به حساب شما نشست.»)
        //   [<round-up line>]                         (optional, mentions «رند»)
        //   موجودی: <balance> ریال
        //   <time>
        //   <date YYYY.MM.DD>
        // e.g.
        //   بلو
        //   رندباکس
        //   سینا عزیز، 5,396,000 ریال بابت قبض برق از حساب شما پرید.
        //   البته 4,000 ریال هم رند شده و در باکس پسانداز نشست.
        //   موجودی: 125,670,170 ریال
        //   ۱۹:۰۱
        //   ۱۴۰۵.۰۸.۰۲
        // «پرید» / «نشست» gives the direction, whatever the title says; the purpose after «بابت» is
        // the description. A round-up moves the change to the user's own Blu savings box, so only
        // the transaction's own amount is recorded. The space before «ریال» may be missing.
        id: 'blu-transaction',
        unit: 'rial',
        direction: { debit: ['پرید'], credit: ['نشست'] }, // i18n-ignore
        pattern: re(String.raw`^بلو\n(?:[^\n\d]+\n)?[^\n\d]*?(?<amount>${P.amount})\s?ریال(?:\s?بابت\s?(?<desc>[^\n]+?))?[،,]?\s?(?:از|به)\s?حساب شما\s?(?<kind>پرید|نشست)\.?(?:\n[^\n]*رند[^\n]*)?\nموجودی\s?:\s?(?<balance>${P.balance})\s?ریال\n(?<time>${P.time})\n(?<date>${P.date})$`), // i18n-ignore
      },
    ],
  },
  {
    bankId: 'pasargad',
    senders: ['B.Pasargad'],
    templates: [
      {
        // 232.800.1442198.1
        // -80,000
        // 06/16_19:45
        // مانده: 31,516,369
        // (an account with a credit line adds the credit used and the credit left, in rials:
        // «میزان اعتبار مصرف شده: 580,000 ریال» and «میزان اعتبار قابل استفاده: 216,707,340 ریال»)
        id: 'pasargad-balance',
        unit: 'rial',
        direction: 'sign',
        pattern: re(String.raw`^(?<account>\d[\d.*]{4,30})\n(?<amount>${P.amount})\n(?<date>${P.date})_(?<time>${P.time})\nمانده\s?:\s?(?<balance>${P.balance})(?:\nمیزان اعتبار\s?مصرف شده\s?:\s?${P.balance}\s?ریال)?(?:\nمیزان اعتبار\s?قابل استفاده\s?:\s?${P.balance}\s?ریال)?$`), // i18n-ignore
      },
    ],
  },
  {
    bankId: 'shahr',
    // Spaces, dots and dashes don't matter (normalizeSender): «BankShahr», «BANK-SHAHR» too
    senders: ['Bank Shahr', 'Shahr Bank'],
    templates: [
      {
        // *بانک شهر*
        // سود
        // واريز به:700814110204
        // مبلغ:377,743ريال
        // موجودي:89,371,480ريال
        // 1405/07/1 00:41:16
        // (the second line names the transaction and may be missing; a withdrawal: «برداشت از:»)
        id: 'shahr-balance',
        unit: 'rial',
        direction: { debit: ['برداشت', 'خرید', 'پرداخت', 'انتقال'], credit: ['واریز'] }, // i18n-ignore
        pattern: re(String.raw`^\*?\s?بانک شهر\s?\*?\n(?:(?<desc>[^\n:]+)\n)?(?<kind>[^\n:]+?)\s?(?:به|از)?\s?:\s?(?<account>${P.digits})\nمبلغ\s?:\s?(?<amount>${P.amount})\s?ریال\nموجودی\s?:\s?(?<balance>${P.balance})\s?ریال\n(?<date>${P.date})\s(?<time>${P.time})(?::\d{2})?$`), // i18n-ignore
      },
    ],
  },
  {
    bankId: 'mellat',
    senders: ['Bank Mellat'],
    templates: [
      {
        // حساب1848394556
        // واریز31,500,000
        // مانده31,894,014
        // 05/06/28-13:57
        id: 'mellat-balance',
        unit: 'rial',
        direction: { debit: ['برداشت', 'خرید', 'پرداخت', 'انتقال'], credit: ['واریز'] }, // i18n-ignore
        pattern: re(String.raw`^حساب\s?:?\s?(?<account>${P.digits})\n(?<kind>[^\d\n+-]+?)\s?:?\s?(?<amount>${P.amount})\nمانده\s?:?\s?(?<balance>${P.balance})\n(?<date>${P.date})-(?<time>${P.time})$`), // i18n-ignore
      },
      {
        // بانک ملت
        // مشتری گرامی، پرداخت بدهی ش.ق 1402243881821 بمبلغ 31,250,000 ریال از محل حساب بشماره 1848394556 انجام شد.
        // 1405/08/22 05:58
        // (a loan installment paid from the account, no balance in the message; «ش.ق» is the
        // facility number's label, «بشماره» may be written «به شماره»; the description keeps the
        // facility so the installment can be told from other payments)
        id: 'mellat-loan-payment',
        unit: 'rial',
        direction: { debit: ['پرداخت'] }, // i18n-ignore
        pattern: re(String.raw`^بانک ملت\nمشتری گرامی[،,]?\s?(?<kind>پرداخت)\s(?<desc>بدهی ش\.?\s?ق\s?\d+)\s?(?:به|ب)\s?مبلغ\s?(?<amount>${P.amount})\s?ریال\s?از محل حساب\s?(?:به|ب)\s?شماره\s?(?<account>${P.digits})\s?انجام شد\.?\n(?<date>${P.date})\s(?<time>${P.time})$`), // i18n-ignore
      },
    ],
  },
  {
    bankId: 'resalat',
    senders: ['ResalatBank'],
    templates: [
      {
        // 10.3372914.1
        // -13,550,000
        // 07/11_00:12
        // مانده: 428,428,242
        // (the same shape as Pasargad's: the sender tells them apart)
        id: 'resalat-balance',
        unit: 'rial',
        direction: 'sign',
        pattern: re(String.raw`^(?<account>\d[\d.*]{4,30})\n(?<amount>${P.amount})\n(?<date>${P.date})_(?<time>${P.time})\nمانده\s?:\s?(?<balance>${P.balance})$`), // i18n-ignore
      },
    ],
  },
  {
    bankId: 'mehr-iran',
    senders: ['B.QMEHRIRAN'],
    templates: [
      {
        // 300362322544
        // 400,000-
        // 1405/7/1-16:31
        // مانده:2,279,556
        id: 'mehr-iran-balance',
        unit: 'rial',
        direction: 'sign',
        pattern: re(String.raw`^(?<account>${P.digits})\n(?<amount>${P.amount})\n(?<date>${P.date})-(?<time>${P.time})\nمانده\s?:\s?(?<balance>${P.balance})$`), // i18n-ignore
      },
    ],
  },
  {
    bankId: 'tejarat',
    senders: ['TejaratBank'],
    templates: [
      {
        // *بانک تجارت*
        // حساب: 0177002186043
        // برداشت: 60,000 ریال
        // از طريق: پایانه فروش
        // مانده: 24,502,460 ریال
        // 1405/07/11
        // 14:15
        // (a deposit: «واریز:» or «واریز حقوق :»; the «از طریق» line, the channel, may be missing;
        // a «کدشعبه: 2080» line may follow it)
        id: 'tejarat-balance',
        unit: 'rial',
        direction: { debit: ['برداشت', 'خرید', 'پرداخت', 'انتقال'], credit: ['واریز'] }, // i18n-ignore
        pattern: re(String.raw`^\*?\s?بانک تجارت\s?\*?\nحساب\s?:\s?(?<account>${P.digits})\n(?<kind>[^\d\n:+-]+?)\s?:\s?(?<amount>${P.amount})\s?ریال\n(?:از طریق\s?:\s?(?<desc>[^\n]+)\n)?(?:کد\s?شعبه\s?:\s?\d+\n)?مانده\s?:\s?(?<balance>${P.balance})\s?ریال\n(?<date>${P.date})\s(?<time>${P.time})$`), // i18n-ignore
      },
    ],
  },
  {
    bankId: 'melli',
    senders: ['700717'],
    templates: [
      {
        // بانك ملي ايران
        // برداشت:500,000-
        // حساب:10000
        // مانده:23,488,359
        // 0705-20:46
        // (the first word names the transaction: برداشت / انتقال / پايا / خريداينترنتي …, the
        // amount's sign its direction; the date is MMDD, no separator)
        id: 'melli-balance',
        unit: 'rial',
        direction: 'sign',
        pattern: re(String.raw`^بانک ملی ایران\n(?<desc>[^\d\n:+-]+?)\s?:\s?(?<amount>${P.amount})\nحساب\s?:\s?(?<account>${P.digits})\nمانده\s?:\s?(?<balance>${P.balance})\n(?<date>\d{4})-(?<time>${P.time})$`), // i18n-ignore
      },
    ],
  },
  {
    bankId: 'khavarmianeh',
    senders: ['KH M BANK'],
    templates: [
      {
        // بانک خاورمیانه
        // 838/000115456
        // -208,000,000
        // 07/08
        // 15:58
        // مانده 536,365
        // برداشت حواله پل
        // (the last line, what it was, may be missing)
        id: 'khavarmianeh-balance',
        unit: 'rial',
        direction: 'sign',
        pattern: re(String.raw`^بانک خاورمیانه\n(?<account>\d[\d/*]{4,30})\n(?<amount>${P.amount})\n(?<date>${P.date})\s(?<time>${P.time})\nمانده\s?:?\s?(?<balance>${P.balance})(?:\n(?<desc>[^\n]+))?$`), // i18n-ignore
      },
      {
        // بانک خاورمیانه
        // انتقال از اینترنت بانک از کارت 0808
        // +5,000,000
        // 838/000115456
        // مانده 5,373,165
        // 09/10
        // 16:43
        // (a transfer: what it was comes first, the amount before the account, the balance before
        // the date; the card named in the first line is the other side's, so it stays in the
        // description)
        id: 'khavarmianeh-transfer',
        unit: 'rial',
        direction: 'sign',
        pattern: re(String.raw`^بانک خاورمیانه\n(?<desc>[^\d\n+-][^\n]*)\n(?<amount>${P.amount})\n(?<account>\d[\d/*]{4,30})\nمانده\s?:?\s?(?<balance>${P.balance})\n(?<date>${P.date})\s(?<time>${P.time})$`), // i18n-ignore
      },
    ],
  },
  {
    bankId: 'post',
    senders: ['POSTBANK'],
    templates: [
      {
        // پست بانک
        // از پرداخت شما متشکریم.
        // شماره تسهیلات:
        // -140,053,000
        // 1405/04/22
        // 14:52
        // مانده: 13,372,884 ریال
        // (a loan installment: the facility number after the colon may be missing or on the same
        // line; the amount's sign is the direction)
        id: 'post-balance',
        unit: 'rial',
        direction: 'sign',
        pattern: re(String.raw`^پست بانک\n(?:[^\d\n+-][^\n]*\n)*?(?<desc>[^\d\n:+-]+?)\s?:\s?(?:\d+\s?)?\n?(?<amount>${P.amount})\n(?<date>${P.date})\n(?<time>${P.time})\nمانده\s?:\s?(?<balance>${P.balance})\s?ریال$`), // i18n-ignore
      },
    ],
  },
];
