import { BsGoogle } from 'react-icons/bs'
import { FaDiscord, FaGithub } from 'react-icons/fa'
import { FaXTwitter } from 'react-icons/fa6'
import {
  LuArrowDown,
  LuArrowLeft,
  LuArrowRight,
  LuArrowUp,
  LuArrowUpRight,
  LuBold,
  LuBookOpen,
  LuBuilding2,
  LuCalendar,
  LuChartColumn,
  LuCheck,
  LuChevronDown,
  LuChevronLeft,
  LuChevronRight,
  LuChevronUp,
  LuChevronsUpDown,
  LuCircleAlert,
  LuCircleCheckBig,
  LuCircleHelp,
  LuCircleX,
  LuCirclePlay,
  LuCircleStop,
  LuClock,
  LuCopy,
  LuCrop,
  LuEllipsis,
  LuExternalLink,
  LuEye,
  LuEyeOff,
  LuFileCheck,
  LuFileDown,
  LuFileSpreadsheet,
  LuGlobe,
  LuGripVertical,
  LuHeadset,
  LuHouse,
  LuIdCard,
  LuImagePlus,
  LuImageUp,
  LuInfo,
  LuItalic,
  LuKeyRound,
  LuLayoutDashboard,
  LuLink,
  LuList,
  LuListOrdered,
  LuLock,
  LuLogOut,
  LuMail,
  LuMaximize2,
  LuMenu,
  LuMessageCircle,
  LuMessagesSquare,
  LuMinus,
  LuNetwork,
  LuPalette,
  LuPanelLeft,
  LuPause,
  LuPencil,
  LuPlus,
  LuRefreshCw,
  LuRocket,
  LuRotateCcw,
  LuRotateCw,
  LuScanEye,
  LuSearch,
  LuSend,
  LuSettings,
  LuShield,
  LuShieldCheck,
  LuSmartphone,
  LuSparkles,
  LuStrikethrough,
  LuTag,
  LuTerminal,
  LuText,
  LuTrash2,
  LuTriangleAlert,
  LuUnderline,
  LuUnlink,
  LuUpload,
  LuUserCheck,
  LuUserCog,
  LuUserPen,
  LuUserPlus,
  LuUsers,
  LuVote,
  LuX,
  LuZap,
  LuZoomIn,
  LuZoomOut,
} from 'react-icons/lu'
import { MdOutlineWhatsapp } from 'react-icons/md'

export type { IconType } from 'react-icons'

// Icons by concept: components import these names, never a react-icons pack, so a glyph changes in one place.

// Actions
export const AddIcon = LuPlus
export const AddImageIcon = LuImagePlus
export const AddUserIcon = LuUserPlus
export const AdjustImageIcon = LuCrop
export const CancelIcon = LuCircleX
export const CloseIcon = LuX
export const CopyIcon = LuCopy
export const DeleteIcon = LuTrash2
export const DownloadFileIcon = LuFileDown
export const EditIcon = LuPencil
export const EnlargeIcon = LuZoomIn
export const ExternalLinkIcon = LuExternalLink
export const GoToIcon = LuArrowUpRight
export const HideIcon = LuEyeOff
export const LogoutIcon = LuLogOut
export const MoreIcon = LuEllipsis
export const PauseIcon = LuPause
export const ReduceIcon = LuZoomOut
export const RefreshIcon = LuRefreshCw
export const ReplaceImageIcon = LuImageUp
export const ResetIcon = LuRotateCcw
export const ResumeIcon = LuCirclePlay
export const RetryIcon = LuRotateCw
export const SearchIcon = LuSearch
export const SendIcon = LuSend
export const StopIcon = LuCircleStop
export const SubtractIcon = LuMinus
export const UploadIcon = LuUpload
export const ViewIcon = LuEye
export const WholeImageIcon = LuMaximize2

// Navigation
export const BackIcon = LuArrowLeft
export const ForwardIcon = LuArrowRight
export const ChevronDownIcon = LuChevronDown
export const ChevronLeftIcon = LuChevronLeft
export const ChevronRightIcon = LuChevronRight
export const ChevronUpIcon = LuChevronUp
export const ChevronsUpDownIcon = LuChevronsUpDown
export const SortAscIcon = LuArrowUp
export const SortDescIcon = LuArrowDown
export const DragHandleIcon = LuGripVertical
export const MenuIcon = LuMenu
export const SidebarIcon = LuPanelLeft

// Status and feedback
export const CheckIcon = LuCheck
export const ErrorIcon = LuCircleAlert
export const HelpIcon = LuCircleHelp
export const InfoIcon = LuInfo
export const SuccessIcon = LuCircleCheckBig
export const WarningIcon = LuTriangleAlert

// Menus and sections
export const CalendarIcon = LuCalendar
export const ChatIcon = LuMessageCircle
export const ClockIcon = LuClock
export const ComplianceIcon = LuFileCheck
export const CustomizationIcon = LuPalette
export const DashboardIcon = LuLayoutDashboard
export const DocsIcon = LuBookOpen
export const ExtraFeaturesIcon = LuZap
export const HomeIcon = LuHouse
export const IdCardIcon = LuIdCard
export const KeyIcon = LuKeyRound
export const LanguageIcon = LuGlobe
export const LinkIcon = LuLink
export const LockIcon = LuLock
export const MailIcon = LuMail
export const MessagesIcon = LuMessagesSquare
export const NetworkIcon = LuNetwork
export const OrganizationIcon = LuBuilding2
export const SmsIcon = LuSmartphone
export const ResultsIcon = LuChartColumn
export const RocketIcon = LuRocket
export const ScanEyeIcon = LuScanEye
export const SecurityIcon = LuShield
export const ShieldCheckIcon = LuShieldCheck
export const SettingsIcon = LuSettings
export const SparklesIcon = LuSparkles
export const SpreadsheetIcon = LuFileSpreadsheet
export const SupportIcon = LuHeadset
export const TerminalIcon = LuTerminal
export const LabelIcon = LuTag
export const UnlinkIcon = LuUnlink
export const UserCheckIcon = LuUserCheck
export const UserCogIcon = LuUserCog
export const UsersIcon = LuUsers
export const VoteIcon = LuVote
export const ProfileIcon = LuUserPen

// Text editor
export const BoldIcon = LuBold
export const BulletListIcon = LuList
export const ItalicIcon = LuItalic
export const NumberedListIcon = LuListOrdered
export const ParagraphIcon = LuText
export const StrikethroughIcon = LuStrikethrough
export const UnderlineIcon = LuUnderline

// Brand marks: Lucide ships none, so they keep their packs
export const DiscordIcon = FaDiscord
export const GithubIcon = FaGithub
export const GoogleIcon = BsGoogle
export const TwitterXIcon = FaXTwitter
export const WhatsappIcon = MdOutlineWhatsapp
