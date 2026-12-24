import { CreatorProgramManageScreen } from "@/components/screens/CreatorProgramManageScreen";

export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function Page() {
  return <CreatorProgramManageScreen />;
}
