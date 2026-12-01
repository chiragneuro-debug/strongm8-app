import Link from "next/link";
import NewClientForm from "./new-client-form";
import { PageHeader } from "@/components/ui";

export default function NewClientPage() {
  return (
    <>
      <Link href="/coach/clients" className="text-sm font-medium text-navy">← Clients</Link>
      <PageHeader title="Add a client" />
      <NewClientForm />
    </>
  );
}
