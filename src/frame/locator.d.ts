interface Window {
  __LOCATOR_DATA__?: Record<string, LocatorFileData>;
}

interface LocatorLoc {
  start: { line: number; column: number };
}

interface LocatorFileData {
  filePath: string;
  projectPath: string;
  expressions: {
    name: string;
    loc: LocatorLoc;
    wrappingComponentId: number | null;
  }[];
  styledDefinitions: { name?: string; loc: LocatorLoc; htmlTag?: string }[];
  components: { name?: string; loc: LocatorLoc }[];
}
