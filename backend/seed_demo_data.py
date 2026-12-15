"""
Synthetic Demo Data Generator for Smart Panchayat AI System
Populates realistic village data for demonstration:
- 6 Wards
- 25+ Households across all wards
- 100+ Family members with diverse demographics
- 15+ Realistic village issues (water, roads, health, education)
- AI Recommendations with RAG matched schemes
"""
import sys
import os
import random

if "backend.app.core.database" in sys.modules:
    from backend.app.core.database import SessionLocal, engine, Base
    from backend.app.models.user import User
    from backend.app.models.ward import Ward
    from backend.app.models.household import Household, HouseholdType
    from backend.app.models.family_member import FamilyMember, Gender, EducationLevel
    from backend.app.models.issue import Issue, IssueCategory, IssueStatus, IssuePriority
    from backend.app.models.issue_update import IssueUpdate
    from backend.app.models.recommendation import AIRecommendation
    from backend.app.services.rag_service import RAGService
    from backend.app.services.decision_service import DecisionSupportService
else:
    sys.path.append(os.path.dirname(os.path.abspath(__file__)))
    from app.core.database import SessionLocal, engine, Base
    from app.models.user import User
    from app.models.ward import Ward
    from app.models.household import Household, HouseholdType
    from app.models.family_member import FamilyMember, Gender, EducationLevel
    from app.models.issue import Issue, IssueCategory, IssueStatus, IssuePriority
    from app.models.issue_update import IssueUpdate
    from app.models.recommendation import AIRecommendation
    from app.services.rag_service import RAGService
    from app.services.decision_service import DecisionSupportService

FIRST_NAMES_MALE = ["Ramesh", "Suresh", "Ganesh", "Santosh", "Vijay", "Anil", "Prakash", "Sachin", "Rahul", "Dattatray", "Tukaram", "Pandurang"]
FIRST_NAMES_FEMALE = ["Sunita", "Savita", "Anita", "Shobha", "Pooja", "Laxmi", "Asha", "Mangal", "Suman", "Rani", "Rekha", "Usha"]
LAST_NAMES = ["Patil", "Deshmukh", "Shinde", "Jadhav", "Pawar", "Kadam", "Chavan", "Gaekwad", "Bhosale", "More", "Kulkarni", "Joshi"]

OCCUPATIONS = ["Farmer", "Agricultural Labourer", "Small Business Owner", "Teacher", "Driver", "Mason", "Shopkeeper", "Unemployed"]

SAMPLE_ISSUES = [
    ("Water", "Drinking water pipeline leak in main chowk", "Main pipeline broken for 3 days leading to severe water shortage for 25 families.", 25, IssuePriority.CRITICAL),
    ("Water", "Low water pressure in Ward 4", "Borewell motor failing, water reaches only 1 hour per day.", 15, IssuePriority.HIGH),
    ("Road & Infrastructure", "Potholes on Main Mandir Road", "Road completely damaged after monsoon, difficult for ambulances and two-wheelers.", 40, IssuePriority.HIGH),
    ("Sanitation", "Open drainage overflow near primary school", "Stagnant water breeding mosquitoes, risk of dengue and malaria for school children.", 50, IssuePriority.CRITICAL),
    ("Health", "Shortage of primary medicines at sub-center", "Fever, cold, and diabetes medicines out of stock for 2 weeks.", 30, IssuePriority.HIGH),
    ("Education", "Shortage of science teachers and lab equipment in ZP school", "High school students lack practical science classes.", 60, IssuePriority.MEDIUM),
    ("Electricity", "Frequent power cuts during irrigation hours", "Farmers facing 8-hour load shedding during crop watering cycles.", 35, IssuePriority.HIGH),
    ("Agriculture", "Fertilizer distribution delay at cooperative society", "Urea and DAP stock delayed during peak sowing season.", 45, IssuePriority.MEDIUM),
    ("Road & Infrastructure", "Street lights not working in Ward 6 outskirts", "Darkness creating safety issues for women and night commuters.", 20, IssuePriority.MEDIUM),
    ("Water", "Contaminated drinking water from community well", "Muddy water coming from well, 4 children reported diarrhea.", 18, IssuePriority.CRITICAL)
]

def reset_demo_data(db):
    """Delete synthetic demo rows in foreign-key order (children before parents).

    issue_updates must go before issues: PostgreSQL enforces the foreign key,
    while SQLite does not by default.
    """
    db.query(AIRecommendation).delete()
    db.query(IssueUpdate).delete()
    db.query(FamilyMember).delete()
    db.query(Issue).delete()
    db.query(Household).delete()
    db.query(Ward).delete()
    db.commit()


def generate_demo_data(allow_reset: bool = False):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()

    try:
        existing_households = db.query(Household).count()
        if existing_households > 0:
            if not allow_reset or os.getenv("ENVIRONMENT", "development").strip().lower() == "production":
                print(
                    f"Existing records found ({existing_households} households); "
                    "skipping destructive wipe to protect operational data."
                )
                return {
                    "skipped": True,
                    "message": f"Skipped demo seeding: {existing_households} existing household(s) preserved.",
                }
            print("Resetting demo data (non-production explicit CLI reset)...")
            reset_demo_data(db)

        print("1. Ensuring Wards...")
        wards = db.query(Ward).order_by(Ward.ward_number.asc()).all()
        if not wards:
            for i in range(1, 7):
                w = Ward(ward_number=i, ward_name=f"Ward {i} - Section {chr(64+i)}", population=0, total_households=0)
                db.add(w)
                wards.append(w)
            db.commit()
            wards = db.query(Ward).order_by(Ward.ward_number.asc()).all()

        print("2. Seeding Government Schemes...")
        RAGService.seed_schemes(db)

        print("3. Generating Households & Family Members...")
        resident_user = db.query(User).filter(User.username == "resident").first()
        households = []

        for i in range(1, 30):
            ward = random.choice(wards)
            is_male_head = random.random() > 0.3
            head_first = random.choice(FIRST_NAMES_MALE if is_male_head else FIRST_NAMES_FEMALE)
            last_name = random.choice(LAST_NAMES)
            head_name = f"{head_first} {last_name}"
            head_age = random.randint(30, 68)
            head_gender = "Male" if is_male_head else "Female"
            head_occ = random.choice(OCCUPATIONS)
            hh_type = random.choices([HouseholdType.APL, HouseholdType.BPL, HouseholdType.ANTODAYA], weights=[0.5, 0.4, 0.1])[0]

            hh = Household(
                household_id=f"HH-W{ward.ward_number}-{1000+i}",
                head_name=head_name,
                head_age=head_age,
                head_gender=head_gender,
                head_occupation=head_occ,
                contact_number="+910000000000",
                address=f"House No. {random.randint(1, 200)}, Near {random.choice(['Temple', 'School', 'Chowk', 'Gram Panchayat', 'Water Tank'])}, Ward {ward.ward_number}",
                ward_id=ward.id,
                owner_user_id=resident_user.id if (i == 1 and resident_user) else None,
                household_type=hh_type,
                annual_income=random.randint(30000, 150000),
                ration_card_number=f"RC-MH-{random.randint(100000, 999999)}",
                total_members=0
            )
            db.add(hh)
            db.flush()

            # Add Head as member
            head_member = FamilyMember(
                household_id=hh.id,
                full_name=head_name,
                age=head_age,
                gender=Gender.MALE if head_gender == "Male" else Gender.FEMALE,
                relation_to_head="Self (Head)",
                aadhar_number=None,
                education_level=random.choice(list(EducationLevel)),
                occupation=head_occ,
                is_employed=head_occ != "Unemployed",
                is_student=False,
                has_health_issues=random.random() < 0.15
            )
            db.add(head_member)
            hh.total_members += 1
            ward.population += 1

            # Add 2 to 5 additional family members
            num_other_members = random.randint(2, 5)

            # Add spouse
            spouse_first = random.choice(FIRST_NAMES_FEMALE if is_male_head else FIRST_NAMES_MALE)
            spouse_gender = Gender.FEMALE if is_male_head else Gender.MALE
            spouse_member = FamilyMember(
                household_id=hh.id,
                full_name=f"{spouse_first} {last_name}",
                age=head_age - random.randint(1, 5),
                gender=spouse_gender,
                relation_to_head="Spouse",
                aadhar_number=None,
                education_level=random.choice(list(EducationLevel)),
                occupation="Homemaker" if spouse_gender == Gender.FEMALE else "Farmer",
                is_employed=random.random() > 0.5,
                is_student=False,
                has_health_issues=random.random() < 0.15
            )
            db.add(spouse_member)
            hh.total_members += 1
            ward.population += 1

            # Add children
            for c in range(num_other_members - 1):
                child_gender = random.choice([Gender.MALE, Gender.FEMALE])
                child_first = random.choice(FIRST_NAMES_MALE if child_gender == Gender.MALE else FIRST_NAMES_FEMALE)
                child_age = random.randint(3, 22)
                is_stud = child_age >= 5 and child_age <= 21

                child = FamilyMember(
                    household_id=hh.id,
                    full_name=f"{child_first} {last_name}",
                    age=child_age,
                    gender=child_gender,
                    relation_to_head="Son" if child_gender == Gender.MALE else "Daughter",
                    aadhar_number=None,
                    education_level=EducationLevel.PRIMARY if child_age < 12 else (EducationLevel.SECONDARY if child_age < 16 else EducationLevel.HIGHER_SECONDARY),
                    occupation="Student" if is_stud else ("None" if child_age < 5 else "Labourer"),
                    is_employed=False,
                    is_student=is_stud,
                    has_health_issues=random.random() < 0.05
                )
                db.add(child)
                hh.total_members += 1
                ward.population += 1

            ward.total_households += 1
            households.append(hh)

        db.commit()
        print(f"[OK] Generated {len(households)} Households and {db.query(FamilyMember).count()} Members across 6 Wards")

        print("4. Generating Sample Village Issues...")
        for cat, title, desc, affected, prio in SAMPLE_ISSUES:
            hh = random.choice(households)
            try:
                cat_enum = IssueCategory(cat)
            except ValueError:
                cat_enum = IssueCategory.OTHER
            issue = Issue(
                issue_id=f"{cat[:3].upper()}-{random.randint(1000, 9999)}",
                household_id=hh.id,
                category=cat_enum,
                title=title,
                description=desc,
                status=IssueStatus.SUBMITTED,
                priority=prio,
                affected_count=affected,
                language="en"
            )
            db.add(issue)
        db.commit()
        print(f"[OK] Created {len(SAMPLE_ISSUES)} Village Issues")

        print("5. Generating AI Decision Recommendations...")
        recs = DecisionSupportService.generate_recommendations_for_all_issues(db)
        print(f"[OK] Generated {len(recs)} AI Recommendations with explainable evidence and RAG schemes")

        print("\n=======================================================")
        print("[SUCCESS] SYNTHETIC DEMO DATA GENERATION COMPLETED SUCCESSFULLY!")
        print("=======================================================")
        return {
            "skipped": False,
            "message": f"Seeded {len(households)} synthetic households and {len(SAMPLE_ISSUES)} sample issues.",
        }

    except Exception as e:
        print(f"Error seeding data: {e}")
        db.rollback()
        raise
    finally:
        db.close()

if __name__ == "__main__":
    reset_flag = "--reset" in sys.argv
    generate_demo_data(allow_reset=reset_flag)
