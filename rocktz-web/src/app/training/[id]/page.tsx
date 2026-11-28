import { TrainingDetailScreen } from "@/components/screens/TrainingDetailScreen";

export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function Page() {
  return <TrainingDetailScreen />;
}
