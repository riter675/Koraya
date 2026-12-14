import { cookies } from "next/headers";
import { Profile } from "@/features/personal/screens/Profile";
import { PERSONAL_THEME_COOKIE, parsePersonalTheme } from "@/features/personal/theme";

export default async function PersonalProfile() {
  // The same cookie the layout reads: the theme picker renders the choice in use on the server too.
  return <Profile theme={parsePersonalTheme((await cookies()).get(PERSONAL_THEME_COOKIE)?.value)} />;
}
