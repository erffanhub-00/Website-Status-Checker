# Website Status Checker

> [English](README.md)

یک صفحه استاتیک ساده برای بررسی لحظه‌ای در دسترس بودن سایت‌ها، بدون نیاز به سرور یا بک‌اند. لیست سایت‌ها در فایل `sites.json` نگه داشته می‌شود و صفحه هر ۳۰ ثانیه آن‌ها را بررسی می‌کند.

[![CI](https://github.com/erffanhub-00/Website-Status-Checker/actions/workflows/ci.yml/badge.svg)](https://github.com/erffanhub-00/Website-Status-Checker/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**نسخه زنده:** https://erffanhub-00.github.io/Website-Status-Checker/

## امکانات

- بررسی در دسترس بودن با متد `HEAD` و تایم‌اوت ۳ ثانیه
- زمان پاسخ به میلی‌ثانیه، با رنگ‌بندی
- بروزرسانی خودکار هر ۳۰ ثانیه، به‌علاوه دکمه بروزرسانی دستی
- حالت «در حال بررسی» برای هر سایت و برای وضعیت کلی — بدون فلش «همه آفلاین» در لود اول
- اعتبارسنجی `sites.json` — ورودی‌های نامعتبر نادیده گرفته می‌شوند و هشدارشان نمایش داده می‌شود
- تم دارک، راست‌چین و کاملاً واکنش‌گرا

## شروع سریع

```bash
git clone https://github.com/erffanhub-00/Website-Status-Checker.git
cd Website-Status-Checker
```

صفحه باید روی HTTP سرو شود — باز کردن مستقیم فایل (`file://`) کار نمی‌کند، چون مرورگر `fetch('sites.json')` را بلاک می‌کند.

```bash
# با پایتون
python3 -m http.server 8000

# یا با npx
npx serve .
```

بعد `http://localhost:8000` را در مرورگر باز کنید.

برای انتشار آنلاین، GitHub Pages را در تنظیمات ریپو، روی شاخه `main` فعال کنید.

## استفاده

برای هر سایت، صفحه یک درخواست `HEAD` با `mode: 'no-cors'` می‌فرستد. اگر سرور در سطح شبکه جواب بدهد، سایت «در دسترس» شمرده می‌شود و زمان پاسخش ثبت می‌شود؛ در صورت تایم‌اوت یا خطای شبکه «غیرقابل دسترس» شمرده می‌شود.

یک محدودیت صادقانه: یک صفحه استاتیک نمی‌تواند کد وضعیت واقعی HTTP سایت دیگری را بخواند، چون پاسخ `no-cors` مبهم است. سایتی که 404 یا 500 برمی‌گرداند ولی سرورش بالا است، اینجا «در دسترس» دیده می‌شود. خواندن کدهای وضعیت واقعی به سرور یا پروکسی نیاز دارد — این ابزار عمداً فقط در دسترس بودن در سطح شبکه را نشان می‌دهد.

### اضافه‌کردن سایت

فایل `sites.json` را ویرایش کنید. هر ورودی به یک نام و یک URL با پروتکل `http` یا `https` نیاز دارد:

```json
[
    { "name": "Google", "url": "https://www.google.com" },
    { "name": "GitHub", "url": "https://github.com" }
]
```

ورودی بدون نام، با URL نامعتبر، یا با پروتکلی غیر از `http`/`https` نادیده گرفته می‌شود، و تعداد ورودی‌های ردشده بالای فهرست نشان داده می‌شود.

## ساختار پروژه

```
Website-Status-Checker/
├── index.html          # صفحه اصلی
├── sites.json          # فهرست سایت‌ها
├── assets/
│   ├── css/
│   │   └── style.css   # استایل‌ها
│   └── js/
│       └── app.js      # منطق بررسی وضعیت
├── tests/
│   └── app.test.js     # تست‌های Node برای اعتبارسنجی و برچسب وضعیت
├── .github/
│   └── workflows/
│       └── ci.yml      # CI: اعتبارسنجی sites.json، بررسی سینتکس JS و اجرای تست‌ها
├── LICENSE
└── README.md
```

## توسعه

ورک‌فلوی CI (`.github/workflows/ci.yml`) با هر پوش و پول ریکوئست به `main` اجرا می‌شود. `sites.json` را اعتبارسنجی می‌کند، سینتکس جاوااسکریپت را چک می‌کند و تست‌های Node را اجرا می‌کند. همان چک‌ها را می‌شود محلی اجرا کرد:

```bash
python3 -m json.tool sites.json > /dev/null
node --check assets/js/app.js
node --test tests/*.test.js
```

## لایسنس

MIT — فایل [LICENSE](LICENSE) را ببینید.

---

## Me
[![Telegram](https://img.shields.io/badge/Telegram-erffan__hub-blue?style=for-the-badge&logo=telegram)](https://t.me/erffan_hub)
[![Twitter](https://img.shields.io/badge/Twitter-@Erffanhub__00-000000?style=for-the-badge&logo=x&logoColor=white)](https://x.com/Erffanhub_00)
[![Gist](https://img.shields.io/badge/Gist-Profile-000000?style=for-the-badge&logo=github)](https://gist.github.com/erffanhub-00)
[![Github](https://img.shields.io/badge/Github-Profile-000000?style=for-the-badge&logo=github)](https://github.com/erffanhub-00)
