import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
    // 예제 프로젝트 테스트는 배포본(dist)을 써요. 테스트 전에 한 번 빌드해요
    globalSetup: ["test/setup/build.ts"],
    testTimeout: 20000,
    hookTimeout: 120000,
  },
});
