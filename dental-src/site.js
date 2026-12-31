'use strict';
// Everything a person may want to edit: facts about the clinic and the text. Text arrays are [fr, ar, en].
exports.CLINIC = {
  name: 'Elegancia Dental', tel: '+213776111812', telShown: '0776 11 18 12', wa: '213776111812',
  maps: 'https://maps.app.goo.gl/LHnPP47eCbHkF16p6?g_st=ac', plus: 'M92M+W7M', rating: 4.8, reviews: 23,
  geo: [35.652329, -0.616777], // from the Google Maps listing
  // JS weekday (0 = Sunday) -> [opens, closes] in minutes after midnight, or null when closed
  hours: { 6: [540, 1080], 0: [810, 1080], 1: [540, 1020], 2: [570, 1140], 3: [540, 1020], 4: [540, 1110], 5: null },
};
exports.WEEK = [6, 0, 1, 2, 3, 4, 5];
exports.DAYS = [
  ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'],
  ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
  ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
];
// The treatments written on the plaque at the clinic's entrance (photo published by the clinic on Google Maps), in the same order.
exports.NEEDS = [
  { id: 'caries', t: ['Caries et traitement des racines', 'علاج تسوس وجذور الأسنان', 'Cavities and root canal treatment'], d: ['Soigner la dent pour la conserver. En cas de forte douleur, appelez plutôt que d’écrire.', 'علاج السن للحفاظ عليه. إذا كان الألم شديداً فاتصل بدلاً من الكتابة.', 'Treating the tooth to keep it. If the pain is severe, call instead of writing.'] },
  { id: 'couronnes', t: ['Couronnes et bridges fixes', 'تيجان وجسور ثابتة', 'Crowns and fixed bridges'], d: ['Recouvrir une dent abîmée ou remplacer une dent absente.', 'تغطية سن متضرر أو تعويض سن مفقود.', 'Covering a damaged tooth or replacing a missing one.'] },
  { id: 'hollywood', t: ['Hollywood smile', 'ابتسامة هوليوود', 'Hollywood smile'], d: ['Retravailler la couleur et la forme des dents visibles.', 'تحسين لون الأسنان الظاهرة وشكلها.', 'Reworking the colour and shape of the visible teeth.'] },
  { id: 'implants', t: ['Implants dentaires numériques', 'زراعة أسنان رقمية', 'Digital dental implants'], d: ['Une racine artificielle posée pour porter une nouvelle dent.', 'جذر صناعي يُثبَّت ليحمل سناً جديداً.', 'An artificial root placed to carry a new tooth.'] },
  { id: 'chirurgie', t: ['Extractions et chirurgie orale', 'قلع أسنان وجراحة الفم', 'Extractions and oral surgery'], d: ['Dites au dentiste si vous prenez un traitement en ce moment.', 'أخبر الطبيب إذا كنت تتناول أي دواء حالياً.', 'Tell the dentist about any medicine you are taking.'] },
  { id: 'enfants', t: ['Dentisterie pour enfants', 'طب أسنان الأطفال', 'Children’s dentistry'], d: ['Indiquez l’âge de l’enfant dans vos précisions.', 'اذكر عمر الطفل في الملاحظات.', 'Mention the child’s age in your notes.'] },
  { id: 'orthodontie', t: ['Orthodontie', 'تقويم وعلاج اعوجاج الأسنان', 'Orthodontics'], d: ['Redresser et aligner des dents mal placées.', 'تصحيح الأسنان المائلة وصفّها.', 'Straightening and aligning teeth.'] },
  { id: 'gouttieres', t: ['Aligneurs transparents', 'تقويم أسنان شفاف', 'Clear aligners'], d: ['Aligner les dents avec des gouttières presque invisibles.', 'صفّ الأسنان بقوالب شفافة شبه غير مرئية.', 'Aligning teeth with nearly invisible trays.'] },
  { id: 'botox', t: ['Botox et fillers', 'بوتكس وفيلر', 'Botox and fillers'], d: ['À décider avec le praticien, après une consultation.', 'يُقرَّر مع الطبيب بعد الاستشارة.', 'To be decided with the practitioner after a consultation.'] },
];
// Extra choices in the booking form only
exports.OTHER = [
  { id: 'controle', t: ['Contrôle ou consultation', 'فحص أو استشارة', 'Check-up or consultation'] },
  { id: 'autre', t: ['Autre demande', 'طلب آخر', 'Something else'] },
];
exports.KINDS = {
  facade: ['La façade', 'الواجهة', 'The front'], reception: ['L’accueil', 'الاستقبال', 'Reception'], decor: ['L’intérieur', 'الديكور الداخلي', 'Inside'],
  equipment: ['L’équipement', 'التجهيزات', 'Equipment'], work: ['Travaux', 'أعمال', 'Work'],
};
exports.T = {
  title: ['Elegancia Dental | Clinique dentaire à Es Senia, Oran', 'Elegancia Dental | عيادة أسنان في السانية، وهران', 'Elegancia Dental | Dental clinic in Es Senia, Oran'],
  desc: ['Clinique de médecine et d’esthétique dentaires à Es Senia, Oran : implants, orthodontie, couronnes, soins pour enfants. Rendez-vous au 0776 11 18 12.', 'عيادة طب وتجميل الأسنان في السانية، وهران: زراعة، تقويم، تيجان وجسور، أسنان الأطفال. للمواعيد: 0776111812.', 'Dental care and cosmetic dentistry in Es Senia, Oran: implants, orthodontics, crowns, children’s dentistry. Appointments on 0776 11 18 12.'],
  skip: ['Aller au contenu', 'إلى المحتوى', 'Skip to content'], menu: ['Menu', 'القائمة', 'Menu'], close: ['Fermer', 'إغلاق', 'Close'], lang: ['Langue', 'اللغة', 'Language'], home: ['Accueil', 'الرئيسية', 'Home'],
  nav: [['La clinique', 'Soins', 'Horaires', 'Avis', 'Contact'], ['العيادة', 'الخدمات', 'أوقات العمل', 'التقييمات', 'اتصل بنا'], ['The clinic', 'Treatments', 'Hours', 'Reviews', 'Contact']],
  navPhotos: ['Photos', 'الصور', 'Photos'],
  h1: ['Votre sourire mérite l’élégance.', 'ابتسامتك تستحق الأناقة.', 'Your smile deserves elegance.'],
  sub: ['Médecine et esthétique dentaires à Es Senia, Oran.', 'عيادة طب وتجميل الأسنان في السانية، وهران.', 'Dental care and cosmetic dentistry in Es Senia, Oran.'],
  book: ['Demander un rendez-vous', 'اطلب موعداً', 'Request an appointment'], bookShort: ['Rendez-vous', 'موعد', 'Book'], discover: ['Découvrir la clinique', 'اكتشف العيادة', 'Discover the clinic'],
  call: ['Appeler', 'اتصال', 'Call'], rate: ['sur Google Maps', 'على Google Maps', 'on Google Maps'], reviewsN: ['23 avis', '23 مراجعة', '23 reviews'],
  about: ['Elegancia Dental vous reçoit à Es Senia six jours sur sept, du samedi au jeudi.', 'تستقبلك Elegancia Dental في السانية ستة أيام في الأسبوع، من السبت إلى الخميس.', 'Elegancia Dental sees patients in Es Senia six days a week, Saturday to Thursday.'],
  aboutP: ['Vous décrivez votre besoin avec vos mots. La clinique vous propose un créneau et vous répond directement, par WhatsApp ou au téléphone.', 'صف احتياجك بكلماتك. تقترح عليك العيادة وقتاً وتجيبك مباشرة عبر WhatsApp أو الهاتف.', 'You describe your need in your own words. The clinic suggests a time and answers you directly, by WhatsApp or phone.'],
  stepsT: ['Comment se passe votre demande', 'كيف يسير طلبك', 'How your request works'],
  steps: [
    [['Vous choisissez', 'Un soin, un jour et une heure qui vous arrangent.'], ['La clinique répond', 'Elle confirme l’horaire ou vous en propose un autre.'], ['Vous venez', 'Le rendez-vous est fixé une fois cette réponse reçue.']],
    [['تختار', 'الخدمة واليوم والساعة المناسبين لك.'], ['العيادة ترد', 'تؤكد الوقت أو تقترح عليك وقتاً آخر.'], ['تأتي', 'يصبح الموعد مثبتاً بعد وصول هذا الرد.']],
    [['You choose', 'A treatment, and the day and time that suit you.'], ['The clinic replies', 'It confirms the time or suggests another.'], ['You come in', 'The appointment is set once you have that reply.']],
  ],
  needsT: ['Les soins de la clinique', 'خدمات العيادة', 'Treatments at the clinic'], needsP: ['Choisissez un soin pour préparer votre demande de rendez-vous.', 'اختر خدمة لتجهيز طلب موعدك.', 'Choose a treatment to prepare your appointment request.'],
  photosT: ['À l’intérieur', 'داخل العيادة', 'Inside the clinic'], techT: ['L’équipement', 'التجهيزات', 'The equipment'],
  hoursT: ['Horaires de la semaine', 'أوقات العمل خلال الأسبوع', 'This week’s hours'], closed: ['Fermé', 'مغلق', 'Closed'], today: ['Aujourd’hui', 'اليوم', 'Today'],
  hoursP: ['Les horaires peuvent changer les jours fériés et pendant les fêtes. Confirmez votre venue par téléphone ou WhatsApp.', 'قد تتغير المواعيد في الأعياد والمناسبات الرسمية. أكّد موعدك عبر الهاتف أو WhatsApp قبل الحضور.', 'Hours may change on public holidays. Confirm your visit by phone or WhatsApp.'],
  revT: ['Les patients en parlent sur Google', 'المرضى يتحدثون عنها على Google', 'Patients talk about it on Google'], revP: ['Note moyenne sur 23 avis. Elle peut avoir évolué depuis : lisez les avis à jour sur la fiche de la clinique.', 'متوسط 23 مراجعة. قد يكون الرقم تغيّر منذ ذلك الحين: اقرأ أحدث المراجعات على صفحة العيادة.', 'Average of 23 reviews. It may have changed since: read the latest reviews on the clinic’s listing.'], revA: ['Lire les avis sur Google Maps', 'اقرأ المراجعات على Google Maps', 'Read the reviews on Google Maps'],
  contactT: ['Venir à la clinique', 'الوصول إلى العيادة', 'Getting to the clinic'], addr: ['Adresse', 'العنوان', 'Address'], addrV: ['Es Senia, Oran, Algérie', 'السانية، وهران، الجزائر', 'Es Senia, Oran, Algeria'], plus: ['Plus Code Google', 'رمز Plus Code', 'Google Plus Code'], phone: ['Téléphone', 'الهاتف', 'Phone'], access: ['Accès', 'الدخول', 'Access'], accessV: ['Entrée accessible en fauteuil roulant', 'مدخل ملائم للكراسي المتحركة', 'Wheelchair-accessible entrance'], route: ['Ouvrir l’itinéraire', 'افتح الموقع على الخريطة', 'Open directions'], copy: ['Copier', 'نسخ', 'Copy'], copied: ['Copié', 'تم النسخ', 'Copied'],
  privacy: ['Confidentialité', 'الخصوصية', 'Privacy'],
  bT: ['Demander un rendez-vous', 'طلب موعد', 'Request an appointment'], bDesc: ['Demandez un rendez-vous à Elegancia Dental, Es Senia, Oran. Votre demande part par WhatsApp et la clinique vous répond.', 'اطلب موعداً في Elegancia Dental بالسانية، وهران. يُرسل طلبك عبر WhatsApp وتجيبك العيادة.', 'Request an appointment at Elegancia Dental, Es Senia, Oran. Your request goes by WhatsApp and the clinic replies.'],
  bP: ['Remplissez ces trois étapes : votre message WhatsApp se rédige tout seul. Le rendez-vous n’est fixé qu’après la réponse de la clinique.', 'املأ هذه الخطوات الثلاث وستُكتب رسالة WhatsApp تلقائياً. لا يصبح الموعد مؤكداً إلا بعد رد العيادة.', 'Fill in these three steps and your WhatsApp message writes itself. The appointment is only set once the clinic replies.'],
  f1: ['Le soin souhaité', 'الخدمة المطلوبة', 'Treatment'], f2: ['Le jour et l’heure', 'اليوم والساعة', 'Day and time'], f3: ['Vos coordonnées', 'بياناتك', 'Your details'],
  day: ['Jour souhaité', 'اليوم المفضل', 'Preferred day'], time: ['Heure souhaitée', 'الوقت المفضل', 'Preferred time'], anyTime: ['N’importe quelle heure', 'أي وقت', 'Any time'], pickDay: ['Choisissez d’abord un jour', 'اختر اليوم أولاً', 'Choose a day first'],
  name: ['Nom complet', 'الاسم الكامل', 'Full name'], tel: ['Numéro de téléphone', 'رقم الهاتف', 'Phone number'], note: ['Précisions (facultatif)', 'ملاحظات إضافية (اختياري)', 'Notes (optional)'], noteH: ['Restez bref et évitez les détails médicaux : vous en parlerez sur place.', 'اكتب باختصار وتجنّب التفاصيل الطبية: ستتحدث عنها في العيادة.', 'Keep it short and leave out medical details: you can discuss them in person.'], msgLang: ['Langue du message', 'لغة الرسالة', 'Message language'],
  preview: ['Votre message', 'رسالتك', 'Your message'], send: ['Envoyer par WhatsApp', 'إرسال عبر WhatsApp', 'Send by WhatsApp'], orCall: ['Ou appelez le', 'أو اتصل على', 'Or call'],
  sentT: ['Demande prête, en attente de la clinique', 'طلبك جاهز وبانتظار موافقة العيادة', 'Request ready, waiting for the clinic'], sentP: ['Appuyez sur Envoyer dans WhatsApp. Ce n’est pas encore un rendez-vous : attendez la confirmation de la clinique.', 'اضغط إرسال داخل WhatsApp. هذا ليس موعداً مؤكداً بعد: انتظر تأكيد العيادة.', 'Press Send in WhatsApp. This is not an appointment yet: wait for the clinic to confirm.'], sentA: ['WhatsApp ne s’est pas ouvert ? Ouvrir le message', 'لم يُفتح WhatsApp؟ افتح الرسالة', 'WhatsApp did not open? Open the message'],
  nojs: ['Ce formulaire a besoin de JavaScript. Appelez la clinique ou écrivez-lui sur WhatsApp :', 'يحتاج هذا النموذج إلى JavaScript. اتصل بالعيادة أو راسلها عبر WhatsApp:', 'This form needs JavaScript. Call the clinic or write on WhatsApp:'],
  hello: ['Bonjour, je souhaite un rendez-vous à Elegancia Dental.', 'السلام عليكم، أود حجز موعد في Elegancia Dental.', 'Bonjour, je souhaite un rendez-vous à Elegancia Dental.'],
  err: { need: ['Choisissez un soin.', 'اختر الخدمة المطلوبة.', 'Choose a treatment.'], day: ['Choisissez un jour.', 'اختر يوماً.', 'Choose a day.'], name: ['Écrivez votre nom complet.', 'اكتب اسمك الكامل.', 'Enter your full name.'], tel: ['Vérifiez le numéro : 10 chiffres, par exemple 0550 12 34 56.', 'تحقق من الرقم: 10 أرقام، مثل 0550123456.', 'Check the number: 10 digits, for example 0550 12 34 56.'], link: ['Retirez les liens de vos précisions.', 'احذف الروابط من الملاحظات.', 'Remove the links from your notes.'] },
  open: ['Ouvert selon l’horaire habituel, ferme dans {d}', 'مفتوحة حسب التوقيت المعتاد، تغلق بعد {d}', 'Open on the usual schedule, closes in {d}'], shut: ['Fermé, ouvre {day} à {h}', 'مغلقة الآن، تفتح {day} على {h}', 'Closed, opens {day} at {h}'], shutToday: ['Fermé pour l’instant, ouvre à {h}', 'مغلقة الآن، تفتح اليوم على {h}', 'Closed for now, opens at {h}'],
  hm: ['{h} h {m} min', '{h} س و{m} د', '{h} h {m} min'], mm: ['{m} min', '{m} د', '{m} min'],
  privT: ['Confidentialité', 'الخصوصية', 'Privacy'], privDesc: ['Ce que ce site fait, et ne fait pas, de vos informations.', 'ما يفعله هذا الموقع ببياناتك وما لا يفعله.', 'What this site does, and does not do, with your information.'],
  priv: [
    [['Votre demande de rendez-vous', 'Le formulaire rédige un message sur votre appareil, puis ouvre WhatsApp. Rien n’est envoyé tant que vous n’appuyez pas sur Envoyer. Ce site n’enregistre ni votre nom, ni votre numéro, ni votre message.'], ['WhatsApp et Google Maps', 'Dès que vous ouvrez WhatsApp ou Google Maps, leurs propres règles de confidentialité s’appliquent. La clinique reçoit votre message dans son compte WhatsApp.'], ['Cookies et mesure d’audience', 'Ce site n’utilise ni cookies, ni publicité, ni outil de mesure d’audience. Les pages sont hébergées par GitHub Pages, qui peut conserver des journaux techniques comme l’adresse IP.'], ['Une question', 'Pour toute question sur vos informations, appelez la clinique au 0776 11 18 12.']],
    [['طلب الموعد', 'يكتب النموذج رسالة على جهازك ثم يفتح WhatsApp. لا يُرسل شيء قبل أن تضغط إرسال. لا يحفظ هذا الموقع اسمك ولا رقمك ولا رسالتك.'], ['واتساب وخرائط Google', 'عند فتح WhatsApp أو Google Maps تُطبَّق سياسات الخصوصية الخاصة بهما. تصل رسالتك إلى حساب العيادة على WhatsApp.'], ['ملفات الارتباط والإحصاءات', 'لا يستخدم هذا الموقع ملفات ارتباط ولا إعلانات ولا أدوات إحصاء. تُستضاف الصفحات على GitHub Pages التي قد تحتفظ بسجلات تقنية مثل عنوان IP.'], ['لديك سؤال؟', 'لأي سؤال عن بياناتك اتصل بالعيادة على الرقم 0776111812.']],
    [['Your appointment request', 'The form writes a message on your device, then opens WhatsApp. Nothing is sent until you press Send. This site does not store your name, your number or your message.'], ['WhatsApp and Google Maps', 'Once you open WhatsApp or Google Maps, their own privacy rules apply. The clinic receives your message in its WhatsApp account.'], ['Cookies and analytics', 'This site uses no cookies, no advertising and no analytics. Pages are hosted by GitHub Pages, which may keep technical logs such as IP addresses.'], ['A question', 'For any question about your information, call the clinic on 0776 11 18 12.']],
  ],
};
// Labels of the WhatsApp message: French and Arabic only
exports.MSG = [
  { hi: 'Bonjour Elegancia Dental, je souhaite demander un rendez-vous.', name: 'Nom', tel: 'Téléphone', need: 'Soin', day: 'Jour souhaité', time: 'Heure souhaitée', any: 'n’importe quelle heure', note: 'Précisions', end: 'Merci de me confirmer la disponibilité.' },
  { hi: 'السلام عليكم Elegancia Dental، أود طلب موعد.', name: 'الاسم', tel: 'الهاتف', need: 'الخدمة', day: 'اليوم المفضل', time: 'الوقت المفضل', any: 'أي وقت', note: 'ملاحظات', end: 'أرجو تأكيد التوفر، وشكراً.' },
];
