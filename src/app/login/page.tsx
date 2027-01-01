import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthForm } from "@/components/auth/AuthForm";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; deleted?: string; confirmed?: string }> }) {
  const { error, deleted, confirmed } = await searchParams;
  return <AuthLayout><AuthForm mode="login" initialError={error === "confirmation" ? "인증 링크가 만료되었거나 유효하지 않습니다. 인증 메일 또는 비밀번호 재설정 메일을 다시 요청해주세요." : ""} initialMessage={deleted ? "탈퇴가 끝났어요. 계정과 저장한 기록을 모두 지웠어요." : confirmed ? "이메일 인증이 끝났어요. 가입한 이메일과 비밀번호로 로그인해주세요." : ""} /></AuthLayout>;
}
