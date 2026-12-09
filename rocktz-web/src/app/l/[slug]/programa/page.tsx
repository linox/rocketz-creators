import type { Metadata } from "next";
import { CompanyProgramClient } from "@/components/CompanyProgramClient";

export function generateStaticParams() {
  return [{ slug: "_" }];
}

export const metadata: Metadata = {
  title: "Programa de criadores",
};

export default function Page() {
  return <CompanyProgramClient />;
}
