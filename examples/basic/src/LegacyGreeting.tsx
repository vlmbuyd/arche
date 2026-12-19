interface LegacyGreetingProps {
  name: string;
}

/** 제안 전 지금 화면이에요. 이름만 부르고 인사 버튼은 없어요 */
export default function LegacyGreeting({ name }: LegacyGreetingProps) {
  return (
    <section style={{ display: "grid", gap: 12, maxWidth: 320 }}>
      <h1 style={{ margin: 0, fontSize: 20 }}>{name}님</h1>
      <p style={{ margin: 0 }}>아직 인사하지 않았어요.</p>
    </section>
  );
}
