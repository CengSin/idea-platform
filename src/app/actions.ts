"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, adminPassword, checkPassword, issueSession } from "@/lib/session";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

export async function loginAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  if (!adminPassword()) return { ok: false, error: "服务端还没有设置 ADMIN_PASSWORD。" };
  if (!checkPassword(String(form.get("password") ?? ""))) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    return { ok: false, error: "密码不正确。" };
  }
  const session = issueSession();
  (await cookies()).set(SESSION_COOKIE, session.value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: session.expires,
  });
  redirect("/admin");
}

export async function logoutAction() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/");
}
