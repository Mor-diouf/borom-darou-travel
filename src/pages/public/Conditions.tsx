import { Conditions as Liste } from "@/components/info/conditions";
import { Card } from "@/components/ui/card";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useSettings } from "@/hooks/useSettings";

/** Les 13 conditions de voyage, avec les montants et les délais des réglages. */
export function Conditions() {
  usePageTitle("Conditions de voyage");
  const settings = useSettings();
  return (
    <Card>
      <h1 className="mb-3 text-2xl font-extrabold tracking-tight md:text-3xl">
        Conditions de voyage
      </h1>
      <Liste settings={settings} />
    </Card>
  );
}
