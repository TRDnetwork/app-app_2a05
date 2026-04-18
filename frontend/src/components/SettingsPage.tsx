import React, { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { supabase } from '../utils/supabaseClient';
import { Button } from './common/Button';
import { Card } from './common/Card';
import { Toast } from './common/Toast';

export const SettingsPage: React.FC = () => {
  const { user, profile } = useAuth();
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ show: boolean; message: string; type: 'success' | 'error' }>({
    show: false,
    message: '',
    type: 'success',
  });

  const handleCreateCheckout = async () => {
    if (!profile?.org_id) return;

    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-checkout', {
        body: { orgId: profile.org_id },
      });

      if (error) throw error;

      // Redirect to Stripe Checkout
      window.location.href = data.url;
    } catch (err: any) {
      console.error('Error creating checkout session:', err);
      setToast({
        show: true,
        message: 'Failed to initiate checkout. Please try again.',
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleManageBilling = async () => {
    try {
      const { data, error } = await supabase.functions.invoke('manage-billing-portal', {
        body: { orgId: profile?.org_id },
      });

      if (error) throw error;

      window.location.href = data.url;
    } catch (err: any) {
      console.error('Error opening billing portal:', err);
      setToast({
        show: true,
        message: 'Failed to open billing portal.',
        type: 'error',
      });
    }
  };

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Billing & Subscription</h1>

      <Card className="mb-6">
        <h2 className="text-xl font-semibold text-gray-800 mb-4">Subscription Plan</h2>
        <p className="text-gray-600 mb-4">
          Manage your subscription and billing details. You are currently on a{' '}
          <strong>Pro plan ($29/month per location)</strong> with a 14-day free trial.
        </p>
        <div className="flex flex-wrap gap-4">
          <Button onClick={handleCreateCheckout} disabled={loading}>
            {loading ? 'Processing...' : 'Start Subscription'}
          </Button>
          <Button variant="secondary" onClick={handleManageBilling}>
            Manage Billing
          </Button>
        </div>
      </Card>

      {toast.show && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast({ ...toast, show: false })}
        />
      )}
    </div>
  );
};