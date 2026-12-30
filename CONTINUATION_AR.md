# استئناف SmartVideoOrganizer — المرحلة الثانية

## المستودع والحالة السابقة
المستودع: https://github.com/mojtabahamed163-ai/SmartVideoOrganizer — الفرع `main`. كان آخر commit قبل المرحلة الثانية `a969d5d` (`fix(privacy): clarify offline and partial-size states`)، ونجح CI المرحلة الأولى في التشغيل `52706673188`. رُفع commit الميزات `ac7ce81` ثم إصلاح الجسر `e198d81` (`fix(audio): serialize cached analysis bridge payload`). لا يحتوي جهاز التطوير المحلي Android SDK؛ لا تدّعِ بناء APK محلياً أو اختبار جهاز فعلي.

## الحالة الحالية لهذه الدفعة
بدأ تنفيذ المرحلة الثانية بعد موافقة المستخدم الصريحة. تضم التغييرات الحالية: جسر Expo Android باستخدام Vosk Android `0.3.75`، وتنزيل اختياري لنموذجين من المصدر الرسمي، استخراج أول 20 ثانية من صوت الفيديو بالـMediaExtractor/MediaCodec، تفريغ محلي في الذاكرة، Room cache لنتائج OCR/الكلام والتصنيف، ودمج نتائج الكلام مع OCR. تشمل أيضاً قاعدة جمع محلية لا تنقل إلا فئة بلغت خمسة فيديوهات، مع حالات `waiting/ready/moved` في Room، واجهة تنزيل النموذجين، تحديث قائمة الأذونات، واختبارات التصنيف والدفعات. التفاصيل الكاملة في `architecture.md` والمتطلبات في `requirements.md`.

تُظهر رؤوس الاستجابة التي جرى التحقق منها في 30 ديسمبر 2026 أحجام أرشيف نحو 333,241,610 بايت للنموذج العربي ونحو 41,205,931 بايت للإنجليزي. المصدران HTTPS الرسميان: `https://alphacephei.com/vosk/models/vosk-model-ar-mgb2-0.4.zip` و`https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip`. قائمة Vosk الرسمية تذكر 318M و40M على الترتيب. لا يوضع أي نموذج داخل Git أو APK.

استُخدم Android `MediaExtractor`/`MediaCodec` بدلاً من FFmpegKit؛ FFmpegKit تقاعد رسمياً وأُوقفت ثنائياته المنشورة. لا يحفظ التطبيق ملف صوت مشتق، ولا يطلب `READ_MEDIA_AUDIO`. في المرحلة الثانية تظهر أذونات Manifest المتوقعة: `READ_MEDIA_VIDEO` و`INTERNET` فقط. الأخير مطلوب لزر التنزيل الاختياري؛ ضوابط الوحدة تقصر الرابط على ملفات النموذج الرسمية المحددة. لا يُرفع صوت أو فيديو أو OCR أو transcript أو أسماء أو بيانات وصفية.

## الفحوص المنجزة محلياً حتى آخر تحديث
- `corepack pnpm install --frozen-lockfile` نجح.
- `pnpm check` نجح بعد معالجة مشكلة تضييق النوع في وحدة دفعات الفيديو.
- `pnpm test`: 92 اختباراً ناجحاً واختبار واحد متجاوز (يتضمن 10 اختبارات لقاعدة الحد الأدنى و6 للتصنيف المدمج).
- `pnpm lint` نجح.
- `CI=1 pnpm exec expo prebuild --platform android --clean` نجح؛ Expo Autolinking يكتشف `video-audio` و`video-mover`.
- التحقق البرمجي من Manifest بعد prebuild نجح؛ القائمة الفعلية لا تتجاوز `READ_MEDIA_VIDEO` و`INTERNET`.
- لم يُبنَ APK محلياً، ولم يجرِ اختبار على جهاز حقيقي.

## حالة GitHub Actions وAPK
فشل التشغيل الأول `52729007733` على `ac7ce81` أثناء `Assemble debug APK`: كان `AsyncFunction("saveCachedAnalysis")` يمرر 10 وسائط، فوق ما يدعمه إصدار Expo. عُدّل الجسر إلى وسيط JSON واحد وفكّه في Kotlin، ثم حُفظ الإصلاح في `e198d81` ودُفع إلى `main`.

نجح التشغيل `52730433797` على SHA الكامل `e198d81e6c945df27238e567c668435fec31339d`: [GitHub Actions](https://github.com/mojtabahamed163-ai/SmartVideoOrganizer/actions/runs/52730433797). نجحت خطوات التثبيت وTypeScript وlint والاختبارات (92 ناجحاً وواحد متجاوز)، وExpo prebuild وفحص Manifest وتجميع APK وفحص أذوناته ورفع artifact.

تم تنزيل artifact `SmartVideoOrganizer-debug-apk` والتحقق منه. الملف `app-debug.apk` حجمه 167,883,845 بايت؛ اجتاز `file` وفحص `unzip -t` بلا أخطاء. بصمة SHA-256: `c43404bae585a777943a263da8426853c1e6770bac88de085a2f07a40ba1196b`. فحص CI داخل APK أكد أن مجموعة أذونات Android الوحيدة هي `READ_MEDIA_VIDEO` و`INTERNET`. لا يحتوي المستودع على APK ولا على نماذج Vosk. لا يوجد اختبار على جهاز Android فعلي.

## آلية حفظ التقدم المطلوبة
أنشئ commit عاديّاً باسم موجز وادفعه إلى `origin/main` بعد كل نقطة مستقرة واجتياز الفحوص. لا تستخدم force-push. حدّث هذا الملف بعد كل مرحلة commit إذا تغيرت الحالة أو نتيجة CI. افحص `git status` وآخر commit قبل متابعة العمل، ثم `gh run list` بعد كل push. إذا فشل GitHub Actions، افحص سجلات البناء وعدّل commit جديداً عادياً. لا تعلن نجاح المرحلة قبل نجاح CI وفحص وجود artifact APK وأذوناته داخله.

## نقطة التسليم
اكتملت المرحلة الثانية وفق متطلبات الدمج الصوتي المحلي مع OCR، وتخزين التحليلات في Room، والانتظار حتى خمسة فيديوهات في الفئة قبل النقل. نجح بناء APK وفحص الأذونات في CI، وتم تنزيل artifact وفحصه وحساب بصمته أعلاه. لا تبدأ المرحلة الثالثة قبل موافقة المستخدم الصريحة بعد عرض نتيجة المرحلة الثانية.

## الحد المتبقي
المرحلة الثالثة غير منفذة: لا توجد شاشة استشارة للمحتوى منخفض الثقة، ولا حفظ قرارات التعلم الذاتي، ولا حزمة الاختبارات النهائية الشاملة. لا تبدأها قبل موافقة المستخدم بعد تسليم المرحلة الثانية.
