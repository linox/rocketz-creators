import { CreatorProgramLandingClient } from "./CreatorProgramLandingClient";

export function generateStaticParams() {
  return [{ slug: "_" }];
}

export default function Page() {
  return <CreatorProgramLandingClient />;
}
