import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";

export default async function Home() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  if (viewer.role === "coach") redirect("/coach");
  if (viewer.role === "client") redirect("/today");
  redirect("/welcome");
}
