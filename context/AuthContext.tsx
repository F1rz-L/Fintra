"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/api";

export interface User {
  id: string;
  name: string;
  email: string;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const storedToken = localStorage.getItem("dyva_token");
    const storedUser = localStorage.getItem("dyva_user");

    if (storedToken && storedUser) {
      setToken(storedToken);
      setUser(JSON.parse(storedUser));
    }
    setIsLoading(false);
  }, []);

  const login = async (email: string, password: string) => {
    const data = await apiRequest<any>("/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });

    // The backend returns "accessToken"
    const jwt = data.accessToken; 
    
    if (!jwt) {
      throw new Error("Server tidak mengembalikan token");
    }

    localStorage.setItem("dyva_token", jwt);
    localStorage.setItem("dyva_user", JSON.stringify(data.user));
    setToken(jwt);
    setUser(data.user);
    router.push("/");
  };

  const register = async (name: string, email: string, password: string) => {
    const data = await apiRequest<any>("/register", {
      method: "POST",
      body: JSON.stringify({ name, email, password }),
    });

    const jwt = data.accessToken;

    if (!jwt) {
      throw new Error("Server tidak mengembalikan token");
    }

    localStorage.setItem("dyva_token", jwt);
    localStorage.setItem("dyva_user", JSON.stringify(data.user));
    setToken(jwt);
    setUser(data.user);
    router.push("/");
  };

  const logout = async () => {
    try {
      await apiRequest("/logout", { method: "POST" });
    } catch (e) {
      // Ignore
    } finally {
      localStorage.removeItem("dyva_token");
      localStorage.removeItem("dyva_user");
      setToken(null);
      setUser(null);
      router.push("/login");
    }
  };

  return (
    <AuthContext.Provider value={{ user, token, isLoading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
