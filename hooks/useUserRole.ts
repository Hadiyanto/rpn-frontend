'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/utils/fetchJson';
import { API_URL } from '@/utils/config';

interface UserRole {
    user_id: string;
    email: string;
    role: string;
    allowed_pages: string[];
}

const DEFAULT_ROLE: UserRole = {
    user_id: '',
    email: '',
    role: 'staff',
    allowed_pages: ['orders'],
};

export function useUserRole(requiredPage?: string) {
    const [userRole, setUserRole] = useState<UserRole>(DEFAULT_ROLE);
    const [loading, setLoading] = useState(true);
    const router = useRouter();

    useEffect(() => {
        let cancelled = false;

        const fetchRole = async () => {
            try {
                // 401 (no/expired session) → apiFetch sends the user to /login.
                const res = await apiFetch(`${API_URL}/api/auth/me`);
                const json = await res.json().catch(() => null);
                if (cancelled) return;
                if (res.ok && json?.status === 'ok' && json.data) setUserRole(json.data);
            } catch {
                // Keep defaults on error
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        fetchRole();
        return () => { cancelled = true; };
    }, []);

    useEffect(() => {
        if (loading || !requiredPage) return;
        if (!userRole.allowed_pages.includes(requiredPage)) {
            router.replace('/orders');
        }
    }, [loading, requiredPage, userRole.allowed_pages, router]);

    return {
        role: userRole.role,
        email: userRole.email,
        allowedPages: userRole.allowed_pages,
        userId: userRole.user_id,
        loading,
    };
}
