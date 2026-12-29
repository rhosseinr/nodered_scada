import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface GuideViewProps {
  onSelectSampleFlow: (flowId: string) => void;
}

const HTTP_SNIPPET = `curl -X POST http://localhost:1880/api/sensor \\
  -H "Content-Type: application/json" \\
  -d '{"room":"server-room","temp":33.5,"humidity":58}'`;

const FUNC_SNIPPET = `const temp = Number(msg.payload?.temp ?? 0);
msg.payload = {
  tempC: temp,
  tempF: Number(((temp * 9) / 5 + 32).toFixed(1)),
  alert: temp > 30
};
return msg;`;

const DOCKER_SNIPPET = `docker run -it -p 1880:1880 --name mynodered nodered/node-red`;

const CodeBlock: React.FC<{ title: string; code: string }> = ({ title, code }) => {
  const [copied, setCopied] = useState(false);

  return (
    <div className="border border-[#E2E5EB] rounded-lg overflow-hidden bg-white">
      <div className="flex items-center justify-between px-4 py-2 bg-[#FAFAFB] border-b border-[#E2E5EB]">
        <span className="text-xs font-medium text-[#374151]">{title}</span>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(code).catch(() => {});
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1200);
          }}
          className="text-[11px] text-[#6B7280] hover:text-[#181B20] flex items-center gap-1 cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'کپی شد' : 'کپی'}</span>
        </button>
      </div>
      <pre
        dir="ltr"
        className="p-4 text-xs font-mono leading-relaxed bg-[#181B20] text-[#E5E7EB] overflow-x-auto"
      >
        {code}
      </pre>
    </div>
  );
};

export const GuideView: React.FC<GuideViewProps> = ({ onSelectSampleFlow }) => {
  return (
    <div className="flex-1 overflow-y-auto bg-[#F4F5F7]">
      <div className="max-w-[920px] mx-auto px-6 py-8 space-y-10">
        <header className="border-b border-[#E2E5EB] pb-6">
          <h1 className="text-2xl font-bold text-[#181B20] tracking-tight" style={{ textWrap: 'balance' }}>
            راهنمای سریع کار با Node-RED
          </h1>
          <p className="text-sm text-[#4B5563] mt-2 leading-relaxed max-w-2xl">
            در Node-RED منطق برنامه به‌شکل جریان‌هایی از نودها ساخته می‌شود. هر نود یک پیام جاوااسکریپتی به نام{' '}
            <code dir="ltr" className="font-mono text-xs bg-white px-1.5 py-0.5 border border-[#E2E5EB] rounded">
              msg
            </code>{' '}
            دریافت می‌کند، آن را تغییر می‌دهد یا مسیریابی می‌کند و از طریق سیم‌ها به نود بعدی می‌فرستد.
          </p>
        </header>

        <section className="space-y-4">
          <h2 className="text-base font-semibold text-[#181B20]">01. مفاهیم کلیدی</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="bg-white border border-[#E2E5EB] rounded-lg p-5 space-y-2">
              <div className="text-sm font-semibold text-[#181B20]">ساختار پیام (msg)</div>
              <p className="text-xs text-[#4B5563] leading-relaxed">
                داده اصلی داخل <span dir="ltr" className="font-mono">msg.payload</span> و موضوع یا مسیر آن داخل{' '}
                <span dir="ltr" className="font-mono">msg.topic</span> قرار می‌گیرد. شناسه یکتای هر پیام نیز{' '}
                <span dir="ltr" className="font-mono">msg._msgid</span> است.
              </p>
            </div>
            <div className="bg-white border border-[#E2E5EB] rounded-lg p-5 space-y-2">
              <div className="text-sm font-semibold text-[#181B20]">سیم‌ها (wires)</div>
              <p className="text-xs text-[#4B5563] leading-relaxed">
                برای اتصال دو نود، پورت دایره‌ای سمت راست نود مبدا را بکشید و روی پورت سمت چپ نود مقصد رها کنید. برای حذف سیم، روی آن کلیک کنید.
              </p>
            </div>
            <div className="bg-white border border-[#E2E5EB] rounded-lg p-5 space-y-2">
              <div className="text-sm font-semibold text-[#181B20]">اجرا و دیباگ</div>
              <p className="text-xs text-[#4B5563] leading-relaxed">
                دکمه کنار نودهای <span dir="ltr" className="font-mono">inject</span> یا{' '}
                <span dir="ltr" className="font-mono">mqtt in</span> جریان را فوراً اجرا می‌کند و نود{' '}
                <span dir="ltr" className="font-mono">debug</span> نتیجه را در پنل سمت چپ چاپ می‌کند.
              </p>
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-base font-semibold text-[#181B20]">02. نمونه‌های آماده داخل این اپ</h2>
          <div className="divide-y divide-[#E2E5EB] bg-white border border-[#E2E5EB] rounded-lg">
            {[
              {
                id: 'flow-iot-temp',
                title: 'سنسور دمای هوشمند (IoT)',
                desc: 'تبدیل دما از سلسیوس به فارنهایت با تابع جاوااسکریپت، بررسی شرط آستانه ۳۰ درجه و ارسال به داشبورد.',
              },
              {
                id: 'flow-orders-api',
                title: 'فیلتر سفارش‌های API',
                desc: 'دریافت آرایه سفارش‌ها، فیلتر خریدهای بالای ۵۰۰ هزار تومان، تغییر topic و شبیه‌سازی تأخیر شبکه.',
              },
              {
                id: 'flow-smart-light',
                title: 'اتوماسیون روشنایی',
                desc: 'تشخیص ساعت روز/شب در رویداد حرکت و روشن یا خاموش کردن کلید وضعیت پارکینگ.',
              },
            ].map((item) => (
              <div
                key={item.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-semibold text-[#181B20]">{item.title}</div>
                  <div className="text-xs text-[#6B7280] mt-0.5">{item.desc}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectSampleFlow(item.id)}
                  className="px-3.5 py-1.5 text-xs font-medium bg-white border border-[#D1D5DB] hover:border-[#991B1B] hover:text-[#991B1B] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start"
                >
                  باز کردن جریان
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-base font-semibold text-[#181B20]">03. استفاده در Node-RED واقعی</h2>
          <p className="text-xs text-[#4B5563] leading-relaxed">
            پس از ساخت جریان در این محیط، از دکمه «خروجی JSON» استفاده کنید و آن را داخل نصب واقعی Node-RED خود ایمپورت کنید:
          </p>
          <div className="space-y-4">
            <CodeBlock title="اجرای سریع Node-RED با Docker" code={DOCKER_SNIPPET} />
            <CodeBlock title="نمونه کد داخل نود function" code={FUNC_SNIPPET} />
            <CodeBlock title="ارسال داده به نود http in در Node-RED" code={HTTP_SNIPPET} />
          </div>
        </section>
      </div>
    </div>
  );
};
