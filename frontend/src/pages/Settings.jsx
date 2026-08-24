import { Helmet } from "react-helmet-async";
import ProfileSetting from "./ProfileSetting";
import "../styles/pages/Settings.css";

export default function Settings() {
  return (
    <>
      <Helmet>
        <title>Settings | DOTr Human Resource Information System</title>
      </Helmet>

      <ProfileSetting />
    </>
  );
}