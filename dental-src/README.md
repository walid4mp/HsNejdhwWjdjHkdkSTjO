# Elegancia Dental — `whsto.com/Elegancia-Dental/`

موقع مستقل بثلاث لغات (الفرنسية `/Elegancia-Dental/`، العربية `/Elegancia-Dental/ar/`، الإنجليزية `/Elegancia-Dental/en/`). صفحات ثابتة بلا خادم ولا قاعدة بيانات. المجلدان `Elegancia-Dental/` و`dental/` مُولَّدان، فلا يُعدَّلان يدوياً. `dental/` هو العنوان الأول ولا يحتوي إلا تحويلات: لا تحذفه.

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

## الشعار والمصادر

`static/logo.svg` مرسوم متجهياً من لافتة العيادة المضيئة في صورة نشرتها العيادة على Google Maps (فبراير 2026)، والخدمات منقولة من لوحة المدخل في الصورة نفسها. إن توفر ملف الشعار الأصلي فاستبدله به، ثم شغّل `node dental-src/render-assets.js`.

النشر: دمج التعديل في `main` ينشره عبر GitHub Pages. التراجع: `git revert` للإيداع.
