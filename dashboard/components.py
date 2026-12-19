GROUPS = {
    "s01": [
        f"{kind}_{sector}"
        for sector in ("Public", "Private", "Cooperative")
        for kind in ("Cash", "NonCash")
    ],
    "s02": ["Cash_Agricultural", "NonCash_Agricultural"],
    "s03": ["Cash_NonAgricultural", "NonCash_NonAgricultural"],
    "s04": ["Cash_Subsidy"],
    "s05": [
        "Cash_Aid",
        "Cash_Interest",
        "Cash_Rent",
        "Cash_Retirement",
        "Cash_Transfer",
        "Cash_Home_Production",
    ],
    "s06": [
        "NonCash_Donation",
        "NonCash_HomeProduction",
        "NonCash_ImputedRent_Mortgage",
        "NonCash_ImputedRent_Ownership",
    ],
}
FIELDS = sum(GROUPS.values(), [])
RAW = [f"DARAMAD{i:02}" for i in range(1, 17)]
