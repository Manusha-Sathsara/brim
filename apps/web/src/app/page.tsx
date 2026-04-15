import { LandingPage } from "@/components/landing/LandingPage";
import { PageLoader } from "@/components/PageLoader";

export default function HomePage() {
  return (
    <>
      <PageLoader />
      <LandingPage />
    </>
  );
}
