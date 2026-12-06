import { supabase } from './supabase.js';

/**
 * Purchases are stored without their own timestamp: join the ledger row that paid
 * for them so the library can sort and show prices without exposing the ledger to
 * other users.
 */
export async function loadPurchases(userId) {
  const { data: purchases, error } = await supabase
    .from('secoin_purchases')
    .select('product_id,transaction_id,order_id');
  if (error) return { error, rows: [] };

  const productIds = (purchases ?? []).map((row) => row.product_id);
  const txIds = (purchases ?? []).map((row) => row.transaction_id);

  const [{ data: products }, { data: transactions }] = await Promise.all([
    productIds.length
      ? supabase.from('products').select('id,name,slug,image_url').in('id', productIds)
      : Promise.resolve({ data: [] }),
    txIds.length
      ? supabase.from('secoin_transactions').select('id,amount,created_at').in('id', txIds)
      : Promise.resolve({ data: [] }),
  ]);

  const productById = new Map((products ?? []).map((row) => [row.id, row]));
  const txById = new Map((transactions ?? []).map((row) => [row.id, row]));
  const rows = (purchases ?? []).map((row) => ({
    ...row,
    user_id: userId,
    product: productById.get(row.product_id) ?? null,
    amount: Math.abs(txById.get(row.transaction_id)?.amount ?? 0),
    created_at: txById.get(row.transaction_id)?.created_at ?? null,
  }));
  rows.sort((a, b) => new Date(b.created_at ?? 0) - new Date(a.created_at ?? 0));
  return { error: null, rows };
}
