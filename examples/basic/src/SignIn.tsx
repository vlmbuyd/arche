import { useState, type FormEvent } from "react";

import { tokens } from "../arche.preview";

const { colors, shadows } = tokens;

/** 이메일과 비밀번호로 로그인해요. 두 칸을 모두 채워야 보내요 */
export default function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError("이메일과 비밀번호를 모두 넣어 주세요.");
      return;
    }
    setError(null);
    setIsSubmitting(true);
  };

  const field = {
    width: "100%",
    boxSizing: "border-box" as const,
    padding: "10px 12px",
    border: `1px solid ${colors.line}`,
    borderRadius: 8,
    background: "#FFFFFF",
    font: "inherit",
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      style={{
        display: "grid",
        gap: 14,
        width: 320,
        padding: 24,
        borderRadius: 14,
        background: "#FFFFFF",
        boxShadow: shadows.card,
      }}
    >
      <h1 style={{ margin: 0, fontSize: 20 }}>다시 오셨네요</h1>
      <p style={{ margin: 0, color: colors.muted }}>
        계정으로 로그인해 이어서 작업해요.
      </p>
      <label style={{ display: "grid", gap: 6, fontSize: 13 }}>
        이메일
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          style={field}
        />
      </label>
      <label style={{ display: "grid", gap: 6, fontSize: 13 }}>
        비밀번호
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          style={field}
        />
      </label>
      {error && (
        <p role="alert" style={{ margin: 0, color: colors.danger }}>
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={isSubmitting}
        style={{
          padding: "10px 12px",
          border: 0,
          borderRadius: 8,
          background: isSubmitting ? colors.accent.soft : colors.accent.strong,
          color: "#FFFFFF",
          font: "inherit",
          fontWeight: 600,
        }}
      >
        {isSubmitting ? "로그인하는 중" : "로그인"}
      </button>
    </form>
  );
}
