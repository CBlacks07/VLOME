import Spa from "../Spa";
import SeoLinks from "../SeoLinks";
import { routeMetadata } from "../seo";

export const metadata = routeMetadata("salles");

export default function Page() {
  return (
    <>
      <Spa initialPage="salles" />
      <SeoLinks />
    </>
  );
}
