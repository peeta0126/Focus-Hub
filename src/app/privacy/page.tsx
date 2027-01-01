import type { Metadata } from "next";
import Link from "next/link";
import { OPERATOR, PRIVACY_EFFECTIVE_DATE } from "@/lib/operator";
import "./privacy.css";

export const metadata: Metadata = { title: "개인정보 처리방침" };

/** Companies abroad that receive data. Keep in step with the code: organize-ai.ts, supabase/functions/reminders, vercel.json. */
const TRANSFERS = [
  { name: "Supabase Pte. Ltd.", contact: "privacy@supabase.com", country: "일본(도쿄)", items: "이메일, 암호화된 비밀번호, 저장한 모든 기록, 접속 기록", when: "가입하고 이용할 때마다", purpose: "로그인 처리와 기록 저장", period: "탈퇴할 때까지" },
  { name: "Vercel Inc.", contact: "privacy@vercel.com", country: "일본(도쿄), 미국", items: "IP 주소, 브라우저 정보, 접속 기록, 화면을 보여주려고 잠시 거쳐 가는 내용", when: "사이트에 접속할 때마다", purpose: "웹사이트 운영", period: "Vercel의 접속 기록 보관 기간까지" },
  { name: "OpenAI", contact: "dsar@openai.com", country: "미국", items: "입력창에 적은 글, 카테고리 이름, 시간대. 일정 삭제를 부탁하면 그 기간의 일정 제목, 날짜, 시간, 카테고리", when: "입력창에서 정리나 찾기를 누를 때", purpose: "글을 일정, 할 일, 노트로 정리하고 인터넷에서 일정 찾기", period: "악용 감시를 위해 최대 30일" },
  { name: "Google LLC (Gmail)", contact: "Google의 개인정보 문의 창구", country: "미국 등", items: "이메일, 인증이나 비밀번호 재설정 링크가 담긴 메일", when: "가입하거나 비밀번호를 재설정할 때", purpose: "가입 인증과 비밀번호 재설정 메일 발송", period: "보낸 메일함에서 지울 때까지" },
  { name: "Google, Apple, Mozilla, Microsoft 중 쓰는 브라우저의 회사", contact: "각 회사의 개인정보 문의 창구", country: "미국 등", items: "알림 주소, 암호화된 알림 내용", when: "켜 둔 알림을 보낼 때", purpose: "기기에 알림 전달", period: "알림이 전달될 때까지" },
];

export default function PrivacyPage() {
  return <main className="privacy-page">
    <Link className="privacy-home" href="/">← Focus Hub</Link>
    <h1>개인정보 처리방침</h1>
    <p>Focus Hub는 일정과 할 일을 정리하는 데 필요한 만큼만 개인정보를 받아요. 무엇을 받아서 어디에 쓰고 언제 지우는지 알려드려요.</p>
    <p className="privacy-date">시행일: {PRIVACY_EFFECTIVE_DATE}</p>

    <h2>1. 받는 정보와 쓰는 곳</h2>
    <ul>
      <li><strong>가입과 로그인:</strong> 이메일, 비밀번호. 비밀번호는 되돌릴 수 없게 암호화해서 저장해요.</li>
      <li><strong>기록 저장:</strong> 직접 적거나 가져온 일정, 할 일, 습관, 목표, 노트, 자료와 카테고리, 날씨 지역, 시간대 설정.</li>
      <li><strong>AI 정리와 인터넷 검색:</strong> 입력창에 적은 글, 하루 사용 횟수.</li>
      <li><strong>알림(켠 사람만):</strong> 브라우저가 만든 알림 주소와 알림 시간 설정.</li>
      <li><strong>자동으로 남는 정보:</strong> IP 주소, 브라우저 정보, 접속 시각. 오류를 찾고 부정 이용을 막는 데 써요.</li>
    </ul>
    <p>서비스를 제공하는 데 꼭 필요한 정보라서 「개인정보 보호법」 제15조 제1항 제4호(계약의 이행)에 따라 처리해요. 광고에 쓰거나 팔지 않아요. 만 14세 미만은 가입할 수 없어요.</p>

    <h2>2. AI 기능</h2>
    <ul>
      <li>적은 글은 OpenAI의 생성형 AI가 일정, 할 일, 노트로 나눠요. 결과가 틀릴 수 있으니 날짜와 내용을 확인해주세요.</li>
      <li>보낸 글은 <a href="https://developers.openai.com/api/docs/guides/your-data">OpenAI 정책</a>에 따라 AI 학습에 쓰이지 않아요. 저희도 학습에 쓰지 않아요.</li>
      <li>주민등록번호, 계좌번호, 비밀번호, 건강 정보나 다른 사람의 개인정보는 입력창에 적지 마세요.</li>
      <li>AI로 보내고 싶지 않으면 입력창 대신 할 일, 캘린더, 노트 화면에서 직접 추가하면 돼요.</li>
      <li>AI 결과에 문제가 있으면 아래 9번의 연락처로 알려주세요.</li>
    </ul>

    <h2>3. 보관 기간과 삭제</h2>
    <ul>
      <li>기록은 직접 지우거나 탈퇴할 때까지 보관해요.</li>
      <li>설정의 <strong>회원 탈퇴</strong>를 누르면 계정과 모든 기록을 데이터베이스에서 바로 지워요. 되살릴 수 없어요.</li>
      <li>접속 기록은 아래 회사들의 보관 기간이 지나면 자동으로 지워져요.</li>
      <li>법에 따라 더 보관해야 하는 정보가 생기면 다른 정보와 나눠서 보관하고 이 페이지에 알려요.</li>
    </ul>

    <h2>4. 제3자 제공</h2>
    <p>개인정보를 다른 곳에 제공하지 않아요. 법에 따라 요구받은 경우만 예외예요.</p>

    <h2>5. 처리를 맡긴 회사와 국외 이전</h2>
    <p>서비스를 운영하려고 아래 회사에 처리를 맡겨요. 모두 인터넷 통신을 암호화해서 보내요. 서비스 계약을 이행하는 데 필요한 처리위탁과 보관이라 「개인정보 보호법」 제28조의8 제1항 제3호에 따라 이 페이지에 공개해요.</p>
    {TRANSFERS.map((company) => <section className="privacy-company" key={company.name} aria-label={company.name}>
      <h3>{company.name}</h3>
      <dl>
        <dt>하는 일</dt><dd>{company.purpose}</dd>
        <dt>보내는 정보</dt><dd>{company.items}</dd>
        <dt>나라</dt><dd>{company.country}</dd>
        <dt>보내는 때</dt><dd>{company.when}</dd>
        <dt>보관 기간</dt><dd>{company.period}</dd>
        <dt>연락처</dt><dd>{company.contact}</dd>
      </dl>
    </section>)}
    <p>국외 이전을 원하지 않으면 가입하지 않거나 탈퇴하면 돼요. Supabase, Vercel, Gmail 없이는 서비스를 이용할 수 없어요. OpenAI는 입력창을 쓰지 않으면, 알림 회사는 알림을 켜지 않으면 정보가 가지 않아요.</p>
    <p>날씨를 보여줄 때는 설정한 지역 이름만 Open-Meteo에 보내요. 누가 물었는지는 보내지 않아요.</p>

    <h2>6. 이용자의 권리</h2>
    <p>본인의 개인정보를 보거나 고치고, 지우고, 처리를 멈춰 달라고 할 수 있어요. 기록은 각 화면에서 바로 고치거나 지울 수 있고, 설정에서 탈퇴할 수 있어요. 나머지는 아래 9번의 연락처로 요청하면 10일 안에 답해드려요. 대리인도 위임장을 내고 요청할 수 있어요.</p>

    <h2>7. 쿠키와 브라우저 저장 공간</h2>
    <p>로그인을 유지하는 쿠키와 테마, 캘린더 보기 방식 같은 화면 설정만 브라우저에 저장해요. 광고나 방문 추적용 쿠키는 쓰지 않아요. 브라우저 설정에서 쿠키를 막을 수 있지만, 그러면 로그인할 수 없어요.</p>

    <h2>8. 안전하게 지키는 방법</h2>
    <ul>
      <li>모든 통신을 암호화하고, 비밀번호는 되돌릴 수 없게 암호화해요.</li>
      <li>데이터베이스가 본인의 기록만 읽고 쓸 수 있게 막아요.</li>
      <li>관리 권한은 운영자만 가지고, 알려진 보안 문제는 업데이트로 고쳐요.</li>
    </ul>

    <h2>9. 개인정보 보호책임자</h2>
    <p>{OPERATOR.name} · <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a></p>
    <p>다른 기관의 도움이 필요하면 아래로 문의할 수 있어요.</p>
    <ul>
      <li>개인정보분쟁조정위원회: 1833-6972, <a href="https://www.kopico.go.kr">kopico.go.kr</a></li>
      <li>개인정보침해신고센터: 118, <a href="https://privacy.kisa.or.kr">privacy.kisa.or.kr</a></li>
      <li>대검찰청: 1301, <a href="https://www.spo.go.kr">spo.go.kr</a></li>
      <li>경찰청: 182, <a href="https://ecrm.police.go.kr">ecrm.police.go.kr</a></li>
    </ul>

    <h2>10. 바뀔 때</h2>
    <p>내용이 바뀌면 시행 전에 이 페이지에 알리고, 중요한 내용이면 이메일이나 앱 화면으로도 알려드려요.</p>
  </main>;
}
