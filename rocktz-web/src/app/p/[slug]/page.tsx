import { CreatorProgramPublicClient } from "@/components/CreatorProgramPublicClient";

export function generateStaticParams() {
  return [{ slug: "_" }];
}

export default function Page() {
  return <CreatorProgramPublicClient />;
}
