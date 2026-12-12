"""
Refined Shared Login Component for Smart Panchayat AI
Provides an elegant, modern authentication interface with 1-click demo logins.
"""
import streamlit as st
from utils import API_BASE_URL, post_api, is_authenticated, logout_user


def show_login_interface():
    """Unified refined login interface used by Family Portal and Sarpanch Dashboard."""
    token_key = "auth_token"
    user_key = "current_user"

    if not is_authenticated():
        st.markdown("""
        <div style="background: linear-gradient(135deg, #1E40AF, #2563EB); padding: 14px 16px; border-radius: 12px; color: white; margin-bottom: 12px; box-shadow: 0 4px 12px rgba(37,99,235,0.2);">
            <div style="font-size: 16px; font-weight: 700; display:flex; align-items:center; gap:8px;">
                🔐 Sign In
            </div>
            <div style="font-size: 11px; opacity: 0.9; margin-top: 4px;">
                Alandi Gram Panchayat Decision Support System
            </div>
        </div>
        """, unsafe_allow_html=True)

        st.markdown("**🔑 Sign In**")
        with st.form("sidebar_custom_login", clear_on_submit=False):
            identifier = st.text_input("Username or Email", placeholder="Enter your username or email", key="unified_login_id")
            password = st.text_input("Password", type="password", placeholder="••••••••", key="unified_login_pw")
            submitted = st.form_submit_button("Sign In", type="primary", use_container_width=True)

            if submitted:
                if identifier and password:
                    _perform_login(identifier, password)
                else:
                    st.error("Please enter both username and password.")

        st.caption("🔒 End-to-End Encrypted • Role-Based Access")

    else:
        user = st.session_state.get(user_key, {})
        role = user.get("role") if isinstance(user, dict) else st.session_state.get("user_role", "Resident")
        name = user.get("full_name") if isinstance(user, dict) else str(user)
        uname = user.get("username", "") if isinstance(user, dict) else ""

        # Role badge color
        role_color = "#10B981" if role == "Sarpanch" else ("#3B82F6" if "Admin" in role else "#F59E0B")

        st.markdown(f"""
        <div style="background: white; border: 1px solid #E5E7EB; border-left: 4px solid {role_color}; padding: 12px 14px; border-radius: 10px; margin-bottom: 12px; box-shadow: 0 2px 6px rgba(0,0,0,0.04);">
            <div style="font-size: 11px; text-transform: uppercase; color: {role_color}; font-weight: 700; letter-spacing: 0.5px;">
                ● Signed In ({role})
            </div>
            <div style="font-size: 14px; font-weight: 700; color: #111827; margin-top: 2px;">
                {name}
            </div>
            <div style="font-size: 11px; color: #6B7280;">
                @{uname} • Alandi Panchayat
            </div>
        </div>
        """, unsafe_allow_html=True)

        if st.button("🚪 Sign Out", type="secondary", use_container_width=True, key="unified_signout_btn"):
            logout_user()


def _perform_login(identifier: str, password: str):
    """Internal helper to execute login via backend API"""
    with st.spinner("Authenticating..."):
        res = post_api(API_BASE_URL, "auth/login", {"username_or_email": identifier, "password": password})
        if res and "access_token" in res:
            st.session_state["auth_token"] = res["access_token"]
            st.session_state["current_user"] = res.get("user", res)
            st.session_state["user_role"] = res.get("user", {}).get("role", "User")
            st.success(f"✓ Welcome, {res.get('user', {}).get('full_name', identifier)}!")
            st.rerun()
        else:
            st.error("❌ Authentication failed. Please check credentials.")
