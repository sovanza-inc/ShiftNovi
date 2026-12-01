import { redirect } from "next/navigation";

/** /people/<id> opens the first profile tab. */
export default async function PersonPage({ params }: PageProps<"/people/[id]">) {
  const { id } = await params;
  redirect(`/people/${id}/personal`);
}
