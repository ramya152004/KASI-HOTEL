import { Outlet, useLocation } from "react-router-dom";
import Navbar from "./Navbar";
import Footer from "./Footer";
import BottomNav from "./BottomNav";
import ChatWidget from "../chat/ChatWidget";

// every page inside this layout gets the Navbar on top, the Footer and the BottomNav.
// <Outlet /> is the place where the page itself is shown (like your Dashboard).
function Layout() {
  const { pathname } = useLocation();
  const isCustomerPage =
    pathname === "/home" ||
    pathname === "/cart" ||
    pathname === "/profile" ||
    pathname.startsWith("/category/") ||
    pathname.startsWith("/restaurant/");

  return (
    <div className="has-bottom-nav">
      <Navbar />
      <Outlet />
      <Footer />
      {isCustomerPage && <ChatWidget />}
      <BottomNav />
    </div>
  );
}
export default Layout;
