'use strict';
// Everything a person may want to edit: facts about the clinic and the text. Text arrays are [fr, ar, en].
exports.CLINIC = {
  name: 'Elegancia Dental', tel: '+213776111812', telShown: '0776 11 18 12', wa: '213776111812',
  maps: 'https://maps.app.goo.gl/LHnPP47eCbHkF16p6?g_st=ac', plus: 'M92M+W7M', rating: 4.8, reviews: 23,
  geo: [35.6523, -0.6168], // decoded from the Plus Code
  // JS weekday (0 = Sunday) -> [opens, closes] in minutes after midnight, or null when closed
  hours: { 6: [540, 1080], 0: [810, 1080], 1: [540, 1020], 2: [570, 1140], 3: [540, 1020], 4: [540, 1110], 5: null },
};
exports.WEEK = [6, 0, 1, 2, 3, 4, 5];
exports.DAYS = [
  ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'],
  ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
  ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
];
// What a patient comes for. These are the patient's needs, not a list of treatments the clinic claims to provide.
exports.NEEDS = [
  { id: 'soin', t: ['Une douleur ou une carie', 'ألم أو تسوّس', 'Pain or a cavity'], d: ['Dites où vous avez mal et depuis quand. En cas de forte douleur, appelez plutôt que d’écrire.', 'اذكر موضع الألم ومنذ متى بدأ. إذا كان الألم شديداً فاتصل بدلاً من الكتابة.', 'Say where it hurts and since when. If the pain is severe, call instead of writing.'] },
  { id: 'controle', t: ['Un contrôle', 'فحص دوري', 'A check-up'], d: ['Pour faire le point, même quand rien ne fait mal.', 'للاطمئنان على أسنانك، حتى إن لم يكن هناك ألم.', 'To see where things stand, even when nothing hurts.'] },
  { id: 'esthetique', t: ['L’aspect de mon sourire', 'مظهر ابتسامتي', 'The look of my smile'], d: ['Couleur, forme, alignement : décrivez ce que vous aimeriez changer.', 'اللون أو الشكل أو الاصطفاف: صف ما تودّ تغييره.', 'Colour, shape, alignment: describe what you would like to change.'] },
  { id: 'manquante', t: ['Une dent absente ou cassée', 'سن مفقود أو مكسور', 'A missing or broken tooth'], d: ['Le dentiste vous expliquera, après examen, les solutions possibles.', 'يشرح لك الطبيب الحلول الممكنة بعد الفحص.', 'The dentist will explain the possible solutions after examining you.'] },
  { id: 'prothese', t: ['Une prothèse ou une couronne', 'تركيبة أو تاج أسنان', 'A denture or a crown'], d: ['Pour une pose, un ajustement ou une réparation, précisez laquelle.', 'للتركيب أو التعديل أو الإصلاح: حدّد ما تحتاجه.', 'For a fitting, an adjustment or a repair, say which one.'] },
  { id: 'autre', t: ['Autre demande', 'طلب آخر', 'Something else'], d: ['Posez votre question, la clinique vous oriente.', 'اطرح سؤالك وستوجّهك العيادة.', 'Ask your question and the clinic will point you the right way.'] },
];
exports.KINDS = {
  facade: ['La façade', 'الواجهة', 'The front'], reception: ['L’accueil', 'الاستقبال', 'Reception'], decor: ['L’intérieur', 'الديكور الداخلي', 'Inside'],
  equipment: ['L’équipement', 'التجهيزات', 'Equipment'], work: ['Travaux', 'أعمال', 'Work'],
};
exports.T = {
  title: ['Elegancia Dental | Clinique dentaire à Es Senia, Oran', 'Elegancia Dental | عيادة أسنان في السانية، وهران', 'Elegancia Dental | Dental clinic in Es Senia, Oran'],
  desc: ['Clinique dentaire à Es Senia, Oran. Horaires, itinéraire et demande de rendez-vous par WhatsApp ou téléphone au 0776 11 18 12.', 'عيادة أسنان في السانية، وهران. أوقات العمل والموقع وطلب موعد عبر WhatsApp أو الهاتف 0776111812.', 'Dental clinic in Es Senia, Oran. Opening hours, directions and appointment requests by WhatsApp or phone on 0776 11 18 12.'],
  skip: ['Aller au contenu', 'إلى المحتوى', 'Skip to content'], menu: ['Menu', 'القائمة', 'Menu'], close: ['Fermer', 'إغلاق', 'Close'], lang: ['Langue', 'اللغة', 'Language'], home: ['Accueil', 'الرئيسية', 'Home'],
  nav: [['La clinique', 'Vos besoins', 'Horaires', 'Avis', 'Contact'], ['العيادة', 'احتياجاتك', 'أوقات العمل', 'التقييمات', 'اتصل بنا'], ['The clinic', 'Your needs', 'Hours', 'Reviews', 'Contact']],
  navPhotos: ['Photos', 'الصور', 'Photos'],
  h1: ['Votre sourire mérite l’élégance.', 'ابتسامتك تستحق الأناقة.', 'Your smile deserves elegance.'],
  sub: ['Clinique dentaire à Es Senia, Oran.', 'عيادة أسنان في السانية، وهران.', 'Dental clinic in Es Senia, Oran.'],
  book: ['Demander un rendez-vous', 'اطلب موعداً', 'Request an appointment'], bookShort: ['Rendez-vous', 'موعد', 'Book'], discover: ['Découvrir la clinique', 'اكتشف العيادة', 'Discover the clinic'],
  call: ['Appeler', 'اتصال', 'Call'], rate: ['sur Google Maps', 'على Google Maps', 'on Google Maps'], reviewsN: ['23 avis', '23 مراجعة', '23 reviews'],
  about: ['Elegancia Dental vous reçoit à Es Senia six jours sur sept, du samedi au jeudi.', 'تستقبلك Elegancia Dental في السانية ستة أيام في الأسبوع، من السبت إلى الخميس.', 'Elegancia Dental sees patients in Es Senia six days a week, Saturday to Thursday.'],
  aboutP: ['Vous décrivez votre besoin avec vos mots. La clinique vous propose un créneau et vous répond directement, par WhatsApp ou au téléphone.', 'صف احتياجك بكلماتك. تقترح عليك العيادة وقتاً وتجيبك مباشرة عبر WhatsApp أو الهاتف.', 'You describe your need in your own words. The clinic suggests a time and answers you directly, by WhatsApp or phone.'],
  stepsT: ['Comment se passe votre demande', 'كيف يسير طلبك', 'How your request works'],
  steps: [
    [['Vous choisissez', 'Un besoin, un jour et une heure qui vous arrangent.'], ['La clinique répond', 'Elle confirme l’horaire ou vous en propose un autre.'], ['Vous venez', 'Le rendez-vous est fixé une fois cette réponse reçue.']],
    [['تختار', 'احتياجك واليوم والساعة المناسبين لك.'], ['العيادة ترد', 'تؤكد الوقت أو تقترح عليك وقتاً آخر.'], ['تأتي', 'يصبح الموعد مثبتاً بعد وصول هذا الرد.']],
    [['You choose', 'A need, and the day and time that suit you.'], ['The clinic replies', 'It confirms the time or suggests another.'], ['You come in', 'The appointment is set once you have that reply.']],
  ],
  needsT: ['Qu’est-ce qui vous amène ?', 'ما الذي تحتاجه؟', 'What brings you in?'], needsP: ['Choisissez ce qui s’en rapproche le plus. La clinique vous confirmera les soins qu’elle peut assurer.', 'اختر الأقرب إلى حالتك. ستؤكد لك العيادة العلاجات التي يمكنها تقديمها.', 'Pick the closest match. The clinic will confirm which treatments it can provide.'],
  photosT: ['À l’intérieur', 'داخل العيادة', 'Inside the clinic'], techT: ['L’équipement', 'التجهيزات', 'The equipment'],
  hoursT: ['Horaires de la semaine', 'أوقات العمل خلال الأسبوع', 'This week’s hours'], closed: ['Fermé', 'مغلق', 'Closed'], today: ['Aujourd’hui', 'اليوم', 'Today'],
  hoursP: ['Les horaires peuvent changer les jours fériés et pendant les fêtes. Confirmez votre venue par téléphone ou WhatsApp.', 'قد تتغير المواعيد في الأعياد والمناسبات الرسمية. أكّد موعدك عبر الهاتف أو WhatsApp قبل الحضور.', 'Hours may change on public holidays. Confirm your visit by phone or WhatsApp.'],
  revT: ['Les patients en parlent sur Google', 'المرضى يتحدثون عنها على Google', 'Patients talk about it on Google'], revP: ['Note moyenne sur 23 avis. Elle peut avoir évolué depuis : lisez les avis à jour sur la fiche de la clinique.', 'متوسط 23 مراجعة. قد يكون الرقم تغيّر منذ ذلك الحين: اقرأ أحدث المراجعات على صفحة العيادة.', 'Average of 23 reviews. It may have changed since: read the latest reviews on the clinic’s listing.'], revA: ['Lire les avis sur Google Maps', 'اقرأ المراجعات على Google Maps', 'Read the reviews on Google Maps'],
  contactT: ['Venir à la clinique', 'الوصول إلى العيادة', 'Getting to the clinic'], addr: ['Adresse', 'العنوان', 'Address'], addrV: ['Es Senia, Oran, Algérie', 'السانية، وهران، الجزائر', 'Es Senia, Oran, Algeria'], plus: ['Plus Code Google', 'رمز Plus Code', 'Google Plus Code'], phone: ['Téléphone', 'الهاتف', 'Phone'], route: ['Ouvrir l’itinéraire', 'افتح الموقع على الخريطة', 'Open directions'], copy: ['Copier', 'نسخ', 'Copy'], copied: ['Copié', 'تم النسخ', 'Copied'],
  privacy: ['Confidentialité', 'الخصوصية', 'Privacy'],
  bT: ['Demander un rendez-vous', 'طلب موعد', 'Request an appointment'], bDesc: ['Demandez un rendez-vous à Elegancia Dental, Es Senia, Oran. Votre demande part par WhatsApp et la clinique vous répond.', 'اطلب موعداً في Elegancia Dental بالسانية، وهران. يُرسل طلبك عبر WhatsApp وتجيبك العيادة.', 'Request an appointment at Elegancia Dental, Es Senia, Oran. Your request goes by WhatsApp and the clinic replies.'],
  bP: ['Remplissez ces trois étapes : votre message WhatsApp se rédige tout seul. Le rendez-vous n’est fixé qu’après la réponse de la clinique.', 'املأ هذه الخطوات الثلاث وستُكتب رسالة WhatsApp تلقائياً. لا يصبح الموعد مؤكداً إلا بعد رد العيادة.', 'Fill in these three steps and your WhatsApp message writes itself. The appointment is only set once the clinic replies.'],
  f1: ['Votre besoin', 'احتياجك', 'Your need'], f2: ['Le jour et l’heure', 'اليوم والساعة', 'Day and time'], f3: ['Vos coordonnées', 'بياناتك', 'Your details'],
  day: ['Jour souhaité', 'اليوم المفضل', 'Preferred day'], time: ['Heure souhaitée', 'الوقت المفضل', 'Preferred time'], anyTime: ['N’importe quelle heure', 'أي وقت', 'Any time'], pickDay: ['Choisissez d’abord un jour', 'اختر اليوم أولاً', 'Choose a day first'],
  name: ['Nom complet', 'الاسم الكامل', 'Full name'], tel: ['Numéro de téléphone', 'رقم الهاتف', 'Phone number'], note: ['Précisions (facultatif)', 'ملاحظات إضافية (اختياري)', 'Notes (optional)'], noteH: ['Restez bref et évitez les détails médicaux : vous en parlerez sur place.', 'اكتب باختصار وتجنّب التفاصيل الطبية: ستتحدث عنها في العيادة.', 'Keep it short and leave out medical details: you can discuss them in person.'], msgLang: ['Langue du message', 'لغة الرسالة', 'Message language'],
  preview: ['Votre message', 'رسالتك', 'Your message'], send: ['Envoyer par WhatsApp', 'إرسال عبر WhatsApp', 'Send by WhatsApp'], orCall: ['Ou appelez le', 'أو اتصل على', 'Or call'],
  sentT: ['Demande prête, en attente de la clinique', 'طلبك جاهز وبانتظار موافقة العيادة', 'Request ready, waiting for the clinic'], sentP: ['Appuyez sur Envoyer dans WhatsApp. Ce n’est pas encore un rendez-vous : attendez la confirmation de la clinique.', 'اضغط إرسال داخل WhatsApp. هذا ليس موعداً مؤكداً بعد: انتظر تأكيد العيادة.', 'Press Send in WhatsApp. This is not an appointment yet: wait for the clinic to confirm.'], sentA: ['WhatsApp ne s’est pas ouvert ? Ouvrir le message', 'لم يُفتح WhatsApp؟ افتح الرسالة', 'WhatsApp did not open? Open the message'],
  nojs: ['Ce formulaire a besoin de JavaScript. Appelez la clinique ou écrivez-lui sur WhatsApp :', 'يحتاج هذا النموذج إلى JavaScript. اتصل بالعيادة أو راسلها عبر WhatsApp:', 'This form needs JavaScript. Call the clinic or write on WhatsApp:'],
  hello: ['Bonjour, je souhaite un rendez-vous à Elegancia Dental.', 'السلام عليكم، أود حجز موعد في Elegancia Dental.', 'Bonjour, je souhaite un rendez-vous à Elegancia Dental.'],
  err: { need: ['Choisissez votre besoin.', 'اختر احتياجك.', 'Choose your need.'], day: ['Choisissez un jour.', 'اختر يوماً.', 'Choose a day.'], name: ['Écrivez votre nom complet.', 'اكتب اسمك الكامل.', 'Enter your full name.'], tel: ['Vérifiez le numéro : 10 chiffres, par exemple 0550 12 34 56.', 'تحقق من الرقم: 10 أرقام، مثل 0550123456.', 'Check the number: 10 digits, for example 0550 12 34 56.'], link: ['Retirez les liens de vos précisions.', 'احذف الروابط من الملاحظات.', 'Remove the links from your notes.'] },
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
  { hi: 'Bonjour Elegancia Dental, je souhaite demander un rendez-vous.', name: 'Nom', tel: 'Téléphone', need: 'Besoin', day: 'Jour souhaité', time: 'Heure souhaitée', any: 'n’importe quelle heure', note: 'Précisions', end: 'Merci de me confirmer la disponibilité.' },
  { hi: 'السلام عليكم Elegancia Dental، أود طلب موعد.', name: 'الاسم', tel: 'الهاتف', need: 'الاحتياج', day: 'اليوم المفضل', time: 'الوقت المفضل', any: 'أي وقت', note: 'ملاحظات', end: 'أرجو تأكيد التوفر، وشكراً.' },
];
