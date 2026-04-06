'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import Button from '@/components/ui/Button';

export default function LoginPage() {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const router = useRouter();

  const handleSendCode = () => {
    if (phone.length === 11) {
      setStep('code');
    }
  };

  const handleLogin = async () => {
    setLoading(true);
    const success = await login(phone, code);
    setLoading(false);
    if (success) {
      router.replace('/');
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center px-8">
      <div className="mb-12 animate-fade-up">
        <div className="w-16 h-16 bg-gradient-to-br from-[#FF8A6B] to-[#FF6B8A] rounded-2xl flex items-center justify-center mb-5 shadow-[0_4px_16px_rgba(255,138,107,0.3)]">
          <span className="text-3xl">🌸</span>
        </div>
        <h1 className="text-3xl font-bold text-[#2D2A26] mb-2">Weekend Us</h1>
        <p className="text-[#A8A29E] text-sm tracking-wide">一对为你们的周末而生的 AI 搭子</p>
      </div>

      {step === 'phone' ? (
        <div className="space-y-4 animate-fade-up">
          <div>
            <label className="text-sm text-[#6B6560] mb-1.5 block">手机号</label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#D4CFC9]">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
                  <path d="M10.5 18.75a.75.75 0 000 1.5h3a.75.75 0 000-1.5h-3z" />
                  <path fillRule="evenodd" d="M8.625 .75A3.375 3.375 0 005.25 4.125v15.75a3.375 3.375 0 003.375 3.375h6.75a3.375 3.375 0 003.375-3.375V4.125A3.375 3.375 0 0015.375.75h-6.75zM7.5 4.125C7.5 3.504 8.004 3 8.625 3h6.75C16 3 16.5 3.504 16.5 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-6.75A1.125 1.125 0 017.5 19.875V4.125z" clipRule="evenodd" />
                </svg>
              </span>
              <input
                type="tel"
                maxLength={11}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                placeholder="请输入手机号"
                className="w-full h-12 pl-11 pr-4 border border-gray-200 rounded-xl text-base focus:outline-none focus:border-[#FFB88C] focus:ring-2 focus:ring-[#FFF0EB] transition-all"
              />
            </div>
          </div>
          <Button onClick={handleSendCode} disabled={phone.length !== 11} className="w-full">
            获取验证码
          </Button>
        </div>
      ) : (
        <div className="space-y-4 animate-fade-up">
          <div>
            <label className="text-sm text-[#6B6560] mb-1.5 block">验证码</label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#D4CFC9]">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
                  <path fillRule="evenodd" d="M12 1.5a5.25 5.25 0 00-5.25 5.25v3a3 3 0 00-3 3v6.75a3 3 0 003 3h10.5a3 3 0 003-3v-6.75a3 3 0 00-3-3v-3c0-2.9-2.35-5.25-5.25-5.25zm3.75 8.25v-3a3.75 3.75 0 10-7.5 0v3h7.5z" clipRule="evenodd" />
                </svg>
              </span>
              <input
                type="text"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                placeholder="输入6位验证码"
                className="w-full h-12 pl-11 pr-4 border border-gray-200 rounded-xl text-base focus:outline-none focus:border-[#FFB88C] focus:ring-2 focus:ring-[#FFF0EB] transition-all"
              />
            </div>
            <p className="text-xs text-[#D4CFC9] mt-1.5">MVP 模式：输入任意6位数字即可登录</p>
          </div>
          <Button onClick={handleLogin} disabled={code.length !== 6 || loading} className="w-full">
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                登录中
              </span>
            ) : '登录'}
          </Button>
          <button onClick={() => setStep('phone')} className="text-sm text-[#A8A29E] w-full text-center py-1">
            返回修改手机号
          </button>
        </div>
      )}
    </div>
  );
}
