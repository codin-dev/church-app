'use client';

import { createContext, useContext } from 'react';

/** True when the domain and HTTPS are handled outside the app (Coolify): the step list leaves the domain step out. */
export const ProxyManagedContext = createContext(false);

export const useProxyManaged = (): boolean => useContext(ProxyManagedContext);
