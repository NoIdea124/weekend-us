'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import CoupleBinding from './steps/CoupleBinding';
import PreferenceSwipe from './steps/PreferenceSwipe';
import BasicSettings from './steps/BasicSettings';
import WaitingForPartner from './steps/WaitingForPartner';

type Step = 'binding' | 'swipe' | 'settings' | 'waiting';

const STEP_ORDER: Step[] = ['binding', 'swipe', 'settings'];

export default function OnboardingPage() {
  const { couple, token } = useAuth();
  const router = useRouter();
  // If already has couple, skip binding
  const initialStep: Step = couple ? 'swipe' : 'binding';
  const [currentStep, setCurrentStep] = useState<Step>(initialStep);

  const goToNext = () => {
    const idx = STEP_ORDER.indexOf(currentStep);
    if (idx < STEP_ORDER.length - 1) {
      setCurrentStep(STEP_ORDER[idx + 1]);
    } else {
      // After settings, check if partner has completed
      handlePostSettings();
    }
  };

  async function handlePostSettings() {
    try {
      const res = await fetch('/api/onboarding/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.both_complete) {
        // Trigger report + plan generation and mark generating state
        fetch('/api/onboarding/report', {
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
        fetch('/api/plans/generate', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        }).catch(() => {});
        sessionStorage.setItem('weekend_us_generating', '1');
        router.replace('/home');
      } else {
        setCurrentStep('waiting');
      }
    } catch {
      setCurrentStep('waiting');
    }
  }

  // Step indicator (only for the 3 main steps)
  const stepIndex = STEP_ORDER.indexOf(currentStep);
  const stepLabels = ['绑定', '偏好', '设置'];
  const showProgress = currentStep !== 'waiting';

  return (
    <div className="min-h-screen bg-[#FFFDFB] relative">
      {/* Top step indicator */}
      {showProgress && (
        <div className="fixed top-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-50 bg-[#FFFDFB]/90 backdrop-blur-sm pt-3 pb-2 px-6">
          <div className="flex items-center gap-1">
            {STEP_ORDER.map((_, i) => (
              <div key={i} className="flex-1 flex items-center gap-1">
                <div
                  className={`h-1 flex-1 rounded-full transition-colors ${
                    i <= stepIndex ? 'bg-gradient-to-r from-[#FF8A6B] to-[#FF6B8A]' : 'bg-[#F5F0ED]'
                  }`}
                />
              </div>
            ))}
          </div>
          <div className="flex justify-between mt-1">
            {stepLabels.map((label, i) => (
              <span
                key={i}
                className={`text-[10px] ${
                  i <= stepIndex ? 'text-[#FF8A6B]' : 'text-[#D4CFC9]'
                }`}
              >
                {label}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Step content */}
      {currentStep === 'binding' && <CoupleBinding onComplete={goToNext} />}
      {currentStep === 'swipe' && <PreferenceSwipe onComplete={goToNext} />}
      {currentStep === 'settings' && <BasicSettings onComplete={goToNext} />}
      {currentStep === 'waiting' && <WaitingForPartner />}
    </div>
  );
}
