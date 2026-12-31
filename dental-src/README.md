# Elegancia Dental — `whsto.com/dental/`

موقع مستقل بثلاث لغات (الفرنسية `/dental/`، العربية `/dental/ar/`، الإنجليزية `/dental/en/`). صفحات ثابتة بلا خادم ولا قاعدة بيانات. المجلد `dental/` مُولَّد، فلا يُعدَّل يدوياً.

| الملف | المحتوى |
|---|---|
| `dental-src/site.js` | معلومات العيادة وأوقات العمل وكل النصوص بثلاث لغات |
| `dental-src/style.css`, `app.js` | التصميم والحركة والحجز |
| `dental-src/photos/` | صور العيادة. لا تظهر أقسام الصور إلا عند وجود صور |
| `scripts/build-dental.js` | البناء: `node scripts/build-dental.js` |
| `test/dental.test.js` | الاختبارات: `node scripts/run-tests.js dental` |

## إضافة صورة حقيقية

```bash
python3 dental-src/photos/add.py photo.jpg --id accueil --kind reception --fr "Le comptoir d'accueil" --ar "مكتب الاستقبال" --en "The reception desk" --hero
node scripts/build-dental.js
```

`--hero` يضع الصورة في أعلى الصفحة. الأنواع: `facade` الواجهة، `reception` الاستقبال، `decor` الديكور، `equipment` التجهيزات (يظهر لها قسم خاص)، `work` الأعمال الطبية (تحتاج `--consent` بعد أخذ إذن المريض كتابياً).

## الشعار

الاسم مكتوب بخط Italiana، والأيقونة `static/icon.svg` مؤقتة وليست شعار العيادة. عند توفر الشعار الأصلي استبدل `icon.svg` ثم شغّل `node dental-src/render-assets.js`.

النشر: دمج التعديل في `main` ينشره عبر GitHub Pages. التراجع: `git revert` للإيداع.
