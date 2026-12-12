import { useEffect } from 'react';
import { useApp } from '../../hooks/useAppContext';
import { processBillingCycle } from '../../utils/helpers';

// The classic Wallets screen moves each credit card on to its next billing
// cycle when it opens, and again whenever the number of entries changes.
// The Spentro wallet screens run the same step so cards keep advancing.
export default function useBillingSync() {
  const { wallets = [], transactions = [], emiLoans = [], updateWallet } = useApp();
  useEffect(() => {
    wallets.forEach((wallet) => {
      if (wallet.type !== 'credit' || !wallet.billingDate) return;
      const updates = processBillingCycle(wallet, transactions, false, emiLoans);
      if (updates) Promise.resolve(updateWallet(wallet.id, updates)).catch((err) => console.error('Spentro: billing cycle update failed', err));
    });
  }, [transactions.length]); // eslint-disable-line react-hooks/exhaustive-deps
}
