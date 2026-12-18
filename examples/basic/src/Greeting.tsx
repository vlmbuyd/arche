import { useState } from "react";

interface GreetingProps {
  name: string;
}

/** 이름을 부르고, 버튼을 누르면 인사를 건네요 */
export default function Greeting({ name }: GreetingProps) {
  const [isGreeted, setIsGreeted] = useState(false);

  return (
    <section style={{ display: "grid", gap: 12, maxWidth: 320 }}>
      <h1 style={{ margin: 0, fontSize: 20 }}>{name}님</h1>
      <p style={{ margin: 0 }}>
        {isGreeted
          ? "반가워요. 오늘도 잘 부탁해요."
          : "아직 인사하지 않았어요."}
      </p>
      <button
        type="button"
        onClick={() => setIsGreeted(true)}
        disabled={isGreeted}
        style={{
          padding: "8px 12px",
          border: 0,
          borderRadius: 8,
          background: "#2F5BEA",
          color: "#FFFFFF",
        }}
      >
        인사하기
      </button>
    </section>
  );
}
