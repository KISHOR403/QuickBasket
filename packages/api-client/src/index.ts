'use client';

import React, { useState } from 'react';
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { Address, Category, Order, PaymentMethod, Product, Vendor } from '@quickbasket/types';
import type { AddressInput } from '@quickbasket/validation';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function getApiBase(): string {
  const proc = (
    globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }
  ).process;
  const configured = proc?.env?.NEXT_PUBLIC_API_URL;
  if (!configured) return '';
  return configured.replace(/\/api\/?$/, '').replace(/\/$/, '');
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${getApiBase()}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    data?: T;
    error?: string;
    code?: string;
  };

  if (!res.ok || json.success === false) {
    throw new ApiError(res.status, json.error || `Request failed (${res.status})`, json.code);
  }

  return json.data as T;
}

export function ApiQueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000,
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      })
  );

  return React.createElement(QueryClientProvider, { client: queryClient }, children);
}

// ==========================================
// QUERIES
// ==========================================

export function useCategoriesQuery() {
  return useQuery<Category[]>({
    queryKey: ['categories'],
    queryFn: () => apiFetch<Category[]>('/api/catalog/categories'),
  });
}

export function useProductsQuery(params?: {
  categorySlug?: string;
  search?: string;
  vendorId?: string;
}) {
  return useQuery<Product[]>({
    queryKey: ['products', params],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (params?.categorySlug) sp.set('categorySlug', params.categorySlug);
      if (params?.search) sp.set('search', params.search);
      if (params?.vendorId) sp.set('vendorId', params.vendorId);
      const qs = sp.toString();
      return apiFetch<Product[]>(`/api/catalog/products${qs ? `?${qs}` : ''}`);
    },
  });
}

export function useProductBySlugQuery(slug: string) {
  return useQuery<Product | undefined>({
    queryKey: ['product', slug],
    queryFn: () => apiFetch<Product>(`/api/catalog/products/${encodeURIComponent(slug)}`),
    enabled: Boolean(slug),
  });
}

export function useVendorsQuery() {
  return useQuery<Vendor[]>({
    queryKey: ['vendors'],
    queryFn: () => apiFetch<Vendor[]>('/api/vendors'),
  });
}

export function useServiceabilityQuery(pincode: string) {
  return useQuery<{
    pincode: string;
    serviceable: boolean;
    etaMinutes: number | null;
    vendors: Array<{ id: string; name: string; deliveryTimeMin: number }>;
  }>({
    queryKey: ['serviceability', pincode],
    queryFn: () => apiFetch(`/api/serviceability?pincode=${encodeURIComponent(pincode)}`),
    enabled: /^[1-9][0-9]{5}$/.test(pincode),
  });
}

export interface CustomerSessionUser {
  id: string;
  phone: string;
  name?: string;
  email?: string;
  role: 'customer';
  walletBalance?: number;
  addresses: Address[];
}

export function useSessionQuery() {
  return useQuery<{ authenticated: boolean; user: CustomerSessionUser | null }>({
    queryKey: ['customer-session'],
    queryFn: () => apiFetch('/api/auth/session'),
  });
}

export function useAddressesQuery(enabled = true) {
  return useQuery<Address[]>({
    queryKey: ['addresses'],
    queryFn: () => apiFetch<Address[]>('/api/addresses'),
    enabled,
  });
}

export function useOrdersQuery(enabled = true) {
  return useQuery<Order[]>({
    queryKey: ['orders'],
    queryFn: () => apiFetch<Order[]>('/api/orders'),
    enabled,
  });
}

export function useOrderByIdQuery(orderId: string) {
  return useQuery<Order>({
    queryKey: ['order', orderId],
    queryFn: () => apiFetch<Order>(`/api/orders/${encodeURIComponent(orderId)}`),
    enabled: Boolean(orderId),
  });
}

// ==========================================
// MUTATIONS
// ==========================================

export interface PlaceOrderPayload {
  idempotencyKey?: string;
  items: Array<{
    productId: string;
    variantId: string;
    quantity: number;
  }>;
  addressId?: string;
  deliveryAddress?: Address;
  paymentMethod: PaymentMethod;
  deliverySlotId?: string;
  deliveryNotes?: string;
  tipAmount?: number;
  couponCode?: string;
}

export function usePlaceOrderMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: PlaceOrderPayload): Promise<Order> => {
      const idempotencyKey =
        payload.idempotencyKey ||
        (typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

      const res = await apiFetch<{ order: Order; idempotentReplay: boolean }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          idempotencyKey,
        }),
      });
      return res.order;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
  });
}

export function useCancelOrderMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ orderId, reason }: { orderId: string; reason: string }) =>
      apiFetch<Order>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['order', vars.orderId] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
  });
}

export function useValidateCouponMutation() {
  return useMutation({
    mutationFn: (payload: { code: string; itemTotal: number }) =>
      apiFetch<{ couponId: string; code: string; discountAmount: number }>('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  });
}

export function useCreateAddressMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: AddressInput) =>
      apiFetch<Address>('/api/addresses', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['addresses'] });
      queryClient.invalidateQueries({ queryKey: ['customer-session'] });
    },
  });
}

export function useDeleteAddressMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (addressId: string) =>
      apiFetch<{ deleted: boolean }>(`/api/addresses/${encodeURIComponent(addressId)}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['addresses'] });
      queryClient.invalidateQueries({ queryKey: ['customer-session'] });
    },
  });
}
