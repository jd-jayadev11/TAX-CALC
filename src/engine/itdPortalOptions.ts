/**
 * Verified AY 2026-27 Income Tax e-Filing Portal dropdown option lists
 * for ITR-1 (Sahaj) and ITR-4 (Sugam). Verbatim portal strings only.
 */

export const EMPLOYER_CATEGORY_OPTIONS: readonly string[] = [
  'Central Government',
  'State Government',
  'Public Sector Undertaking',
  'CG-Pensioners',
  'SG-Pensioners',
  'PSU-Pensioners',
  'Other-Pensioners',
  'Others',
  'Not Applicable',
];

export const SEC10_ALLOWANCE_OPTIONS: readonly string[] = [
  'Sec 10(6)-Remuneration received as an official, by whatever name called, of an embassy, high commission etc.',
  'Sec 10(7)-Allowances or perquisites paid or allowed as such outside India by the Government to a citizen of India for rendering service outside India',
  'Sec 10(10)-Death-cum-retirement gratuity received',
  'Sec 10(10A)-Commuted value of pension received',
  'Sec 10(10AA)-Earned leave encashment on Retirement',
  'Sec 10(10B)-First proviso - Compensation limit notified by CG in the Official Gazette',
  'Sec 10(10B)-Second proviso - Compensation under scheme approved by the Central Government',
  'Sec 10(10C)- Amount received/receivable on voluntary retirement or termination of service',
  'Sec 10(10CC)-Tax paid by employer on non-monetary perquisite',
  'Sec 10(14)(i) -Allowances referred in sub-clauses (a) to (c) of sub-rule (1) in Rule 2BB',
  'Sec 10(14)(ii) -Transport allowance granted to certain physically handicapped assessee',
];

export const PROPERTY_OWNER_OPTIONS: readonly string[] = [
  'Self',
  'Minor',
  'Spouse',
  'Others',
];

export const PROP_CO_OWNED_OPTIONS: readonly string[] = ['Yes', 'No'];

export const PROPERTY_USAGE_OPTIONS: readonly string[] = [
  'Self Occupied',
  'Let Out',
  'Deemed let out',
];

export const LOAN_TAKEN_FROM_OPTIONS: readonly string[] = [
  'Bank',
  'Other than bank',
];

export const STATE_CODE_OPTIONS: readonly string[] = [
  '01-Andaman and Nicobar islands',
  '02-Andhra Pradesh',
  '03-Arunachal Pradesh',
  '04-Assam',
  '05-Bihar',
  '06-Chandigarh',
  '33-Chhattisgarh',
  '07-Dadra Nagar and Haveli',
  '08-Daman and Diu',
  '09-Delhi',
  '10-Goa',
  '11-Gujarat',
  '12-Haryana',
  '13-Himachal Pradesh',
  '14-Jammu and Kashmir',
  '35-Jharkhand',
  '15-Karnataka',
  '16-Kerala',
  '17-Lakshadweep',
  '18-Madhya Pradesh',
  '19-Maharashtra',
  '20-Manipur',
  '21-Meghalaya',
  '22-Mizoram',
  '23-Nagaland',
  '24-Odisha',
  '25-Puducherry',
  '26-Punjab',
  '27-Rajasthan',
  '28-Sikkim',
  '29-Tamil Nadu',
  '36-Telangana',
  '30-Tripura',
  '31-Uttar Pradesh',
  '34-Uttarakhand',
  '32-West Bengal',
  '37-Ladakh',
  '99-Foreign',
];

export const BUSINESS_CODE_ADA_OPTIONS: readonly string[] = [
  '14001-Software development',
  '14002-Other software consultancy',
  '14003-Data processing',
  '14004-Database activities and distribution of electronic content',
  '14006-BPO services',
  '14008-Maintenance and repair of office, accounting and computing machinery',
  '16001-Legal profession',
  '16002-Accounting, book-keeping and auditing profession',
  '16003-Tax consultancy',
  '16004-Architectural profession',
  '16005-Engineering and technical consultancy',
  '16007-Fashion designing',
  '16008-Interior decoration',
  '16009-Photography',
  '16013-Business and management consultancy activities',
  '16018-Secretarial activities',
  '16019_1-Medical Profession',
  '18002-Speciality and super speciality hospitals',
  '18003-Nursing homes',
  '18004-Diagnostic centres',
  '18005-Pathological laboratories',
  '18010-Medical clinics',
  '18011-Dental practice',
  '18012-Ayurveda practice',
  '18013-Unani practice',
  '18014-Homeopathy practice',
  '18015-Nurses, physiotherapists or other para-medical practitioners',
  '18016-Veterinary hospitals and practice',
  '18017-Medical education',
  '18018-Medical research',
  '18019-Practice of other alternative medicine',
  '20010-Individual artists excluding authors',
  '20011-Literary activities',
  '20012-Other cultural activities n.e.c.',
  '16020-Film Artist',
  '18001-General hospitals',
  '18020-Other healthcare services',
  '16021-Social Media Influencers',
];

export const BUSINESS_CODE_AE_OPTIONS: readonly string[] = [
  '08001-Renting of land transport equipment',
  '11002-Packers and movers',
  '11008-Freight transport by road',
  '11010-Forwarding of freight',
  '11011-Receiving and acceptance of freight',
  '11012-Cargo handling',
  '11015-Other Transport and Logistics services n.e.c',
];

export const OWNED_LEASED_HIRED_OPTIONS: readonly string[] = [
  'Hired',
  'Owned',
  'Leased',
];

export const BUSINESS_CODE_AD_OPTIONS: readonly string[] = [
  '09001-Wholesale and retail sale of motor vehicles',
  '09002-Repair and maintenance of motor vehicles',
  '09003-Sale of motor parts and accessories- wholesale and retail',
  '09004-Retail sale of automotive fuel',
  '09007-Wholesale of food and beverages and tobacco',
  '09011-Wholesale of construction material',
  '09018-Wholesale of electronic parts and equipment',
  '09021-Retail sale of food, beverages and tobacco in specialized stores',
  '09022-Retail sale of other goods in specialized stores',
  '09023-Retail sale in non-specialized stores',
  '09024-Retail sale of textiles, apparel, footwear, leather goods',
  '09025-Retail sale of other household appliances',
  '09026-Retail sale of hardware, paint and glass',
  '09027-Wholesale of other products n.e.c',
  '09028-Retail sale of other products n.e.c',
  '10007-Restaurants – with bars',
  '10008-Restaurants – without bars',
  '10010-Independent caterers',
  '11001-Travel agencies and tour operators',
  '14005-Other IT enabled services',
  '14009-Computer training and educational institutes',
  '14010-Other computation related services n.e.c.',
  '16006-Advertising',
  '16019-Other professional services n.e.c.',
  '17006-Coaching centres and tuitions',
  '18009-Medical suppliers, agencies and stores',
  '21001-Hair dressing and other beauty treatment',
  '21008_1-Event Management',
  '21008-Other services n.e.c.',
];

export const OS_NATURE_OPTIONS: readonly string[] = [
  'Interest from Saving Bank Account',
  'Interest from Deposit(Bank/Post Office/Cooperative Society)',
  'Interest from Income Tax Refund',
  'Family pension',
  'Dividend',
  'Interest accrued on contributions to provident fund to the extent taxable as per first proviso to section 10(11)',
  'Interest accrued on contributions to provident fund to the extent taxable as per second proviso to section 10(11)',
  'Interest accrued on contributions to provident fund to the extent taxable as per first proviso to section 10(12)',
  'Interest accrued on contributions to provident fund to the extent taxable as per second proviso to section 10(12)',
  'Any Other',
];

export const EXEMPT_INCOME_CATEGORY_OPTIONS: readonly string[] = [
  'Agricultural & related incomes',
  'Compensation/other sums received by government or other approved entities',
  'Income from specified Investments',
  'Specified sums received by armed forces personnel',
  'Sums received by Senior Citizens/Minors',
  'Sums received by specified Category of Taxpayers',
  'Sums received from policies/contributions such as LIC/NPS/PF/Sukanya Samriddhi Yojana',
  'Other Incomes',
];

export const EXEMPT_INCOME_SUBCATEGORY_OPTIONS: readonly string[] = [
  '10(1)-Agricultural income(Less than or equal to 5000)',
  '10(30)-subsidy received from or through the Tea Board',
  '10(31)-Rubber/Coffee/Tea development accounts/funds',
  '10(10BB)-payments made under the Bhopal Gas Leak Disaster',
  '10(10BC)-Any amount from the Central/State Govt./local authority by way of compensation on account of any disaster',
  '10(17A)-Award instituted by Government',
  '10(12AB)-any sum received as lump sum amount as per clause (vi) of paragraph 2 of the notification number FX-1/3/2024-PR',
  '10(15)-Interest on specified securities/investments',
  '10(23FBB)-income referred to in section 115UB, accruing or arising to, or received by, a unit holder of an investment fund',
  '10(23FD)Unit holder income from Business Trust (certain parts)',
  '10(35)-Income from specified Mutual Funds',
  '10(35A)-distributed income referred to in section 115TA received from a securitisation trust',
  '10(12C)-Agniveer Corpus Fund income',
  '10(18)-Pension received by winner of "Param Vir Chakra" or "Maha Vir Chakra" or "Vir Chakra" or such other gallantry award',
  '10(19)-Armed Forces Family pension in case of death during operational duty',
  '10(23AA)-Sum received by any person on behalf of any Fund established by the armed forces',
  'Defence Medical Disability Pension',
  "10(32)-Minor child's income—small exemption",
  '10(43)-Reverse mortgage—payments to senior citizens',
  '10(19A)-Annual value of one palace in occupation of ex-ruler',
  '10(26)-Any income as referred to in section 10(26)',
  '10(26AAA)-Any income as referred to in section 10(26AAA)',
  '10(10D)-Any sum received under a life insurance policy, including the sum allocated by way of bonus on such policy except sum as mentioned in sub-clause (a) to (d) of Sec.10(10D)',
  '10(11)-Statutory Provident Fund received',
  '10(11A)-Sum received from an account opened under the Sukanya Samriddhi Yojana',
  '10(12)-Recognized Provident Fund received',
  '10(12A)-Any payment from the National Pension System Trust to an assessee',
  '10(12AA)-any payment from the National Pension System Trust',
  '10(12B)-Any payment from the National Pension System Trust to a Central Govt. Employee',
  '10(12BA)-partial withdrawal made from the National Pension System',
  '10(13)-Approved superannuation fund received',
  '10(25)-Sum received by trustees on behalf of approved superannuation, gratuity, or pension funds',
  '10(44)-Income received by any person for, or on behalf of, the New Pension System Trust',
  "10(2)-Member's share from HUF",
  '10(16)-Scholarships for education',
  'Income exempt as per CBDT Circular',
  'Income exempt as per CBDT Notification',
  'Receipts not in the nature of income',
];

export const TDS_SECTION_SHORT_CODES: readonly string[] = [
  '194A',
  '194J',
  '194I',
  '194C',
  '194H',
  '194IA',
  '194IB',
];

export const DEDUCTED_YEAR_SHORT_OPTIONS: readonly string[] = [
  '2025-26',
  '2024-25',
  '2023-24',
];

export const HEAD_OF_INCOME_SHORT_OPTIONS: readonly string[] = [
  '',
  'Business',
  'Other Sources',
  'House Property',
  'Salaries',
];
